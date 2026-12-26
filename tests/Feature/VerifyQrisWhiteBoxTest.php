<?php

namespace Tests\Feature;

use App\Models\CashCategory;
use App\Models\CashTransaction;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\User;
use Illuminate\Database\Connection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

require_once dirname(__DIR__).'/QrisPaymentFixtures.php';

/**
 * White box OrderController::verifyQris(): satu tes untuk tiap jalur independen (41 jalur).
 * Midtrans selalu dipalsukan dengan Http::fake, tidak ada permintaan keluar.
 */
class VerifyQrisWhiteBoxTest extends TestCase
{
    use RefreshDatabase;

    private User $kasir;

    private Payment $payment;

    /** Jawaban palsu Midtrans yang berlaku untuk pemanggilan berikutnya. */
    private \Closure $jawaban;

    public static function jalur(): array
    {
        return [
            'J01 Settlement valid, pembayaran pending' => [['status' => 200, 'hasil' => 'success']],
            'J02 Koneksi ke provider gagal' => [['status' => 503, 'pesan' => 'Verifikasi provider belum tersedia.', 'koneksi' => true]],
            'J03 HTTP 404 pada notifikasi' => [['status' => 503, 'pesan' => 'Status provider belum tersedia.', 'kanal' => 'notify', 'http' => 404, 'mentah' => '{}']],
            'J04 HTTP 404 pada cek status' => [['status' => 202, 'hasil' => 'pending', 'http' => 404, 'mentah' => '{}']],
            'J05 HTTP 200 berisi status_code 404' => [['status' => 202, 'hasil' => 'pending', 'mentah' => '{"status_code":"404"}']],
            'J06 Provider error 500' => [['status' => 503, 'pesan' => 'Verifikasi provider belum tersedia.', 'http' => 500, 'mentah' => '{}']],
            'J07 Respons bukan JSON' => [['status' => 503, 'pesan' => 'Respons provider tidak valid.', 'mentah' => 'bukan-json']],
            'J08 gross_amount tidak dikirim' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'hapus' => ['gross_amount']]],
            'J09 gross_amount bukan string' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['gross_amount' => 184800]]],
            'J10 gross_amount bukan format nominal' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['gross_amount' => 'abc']]],
            'J11 Nominal berbeda' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['gross_amount' => '1.00']]],
            'J12 order_id tidak dikirim' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'hapus' => ['order_id']]],
            'J13 order_id berbeda' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['order_id' => 'LAIN']]],
            'J14 currency tidak dikirim' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'hapus' => ['currency']]],
            'J15 Mata uang bukan IDR' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['currency' => 'USD']]],
            'J16 payment_type tidak dikirim' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'hapus' => ['payment_type']]],
            'J17 Bukan QRIS' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['payment_type' => 'bank_transfer']]],
            'J18 merchant_id tidak dikirim' => [['status' => 200, 'hasil' => 'success', 'hapus' => ['merchant_id']]],
            'J19 merchant_id milik toko lain' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['merchant_id' => 'LAIN']]],
            'J20 fraud_status tidak dikirim' => [['status' => 200, 'hasil' => 'success', 'hapus' => ['fraud_status']]],
            'J21 fraud_status deny' => [['status' => 409, 'pesan' => 'Fakta provider tidak cocok; rekonsiliasi diperlukan.', 'ubah' => ['fraud_status' => 'deny']]],
            'J22 transaction_status tidak dikirim' => [['status' => 202, 'hasil' => 'pending', 'hapus' => ['transaction_status']]],
            'J23 Settlement tanpa status_code' => [['status' => 409, 'pesan' => 'Status provider tidak konsisten.', 'hapus' => ['status_code']]],
            'J24 Settlement dengan status_code 201' => [['status' => 409, 'pesan' => 'Status provider tidak konsisten.', 'ubah' => ['status_code' => '201']]],
            'J25 Gagal menyimpan ke database' => [['status' => 503, 'pesan' => 'Pencatatan belum berhasil; rekonsiliasi diperlukan.', 'saat' => 'db_error']],
            'J26 Percobaan bayar hilang' => [['status' => 409, 'pesan' => 'Percobaan berubah.', 'saat' => 'delete_payment']],
            'J27 Referensi pembayaran berubah' => [['status' => 409, 'pesan' => 'Percobaan berubah.', 'saat' => 'change_reference']],
            'J28 Sudah success, dicek lagi' => [['status' => 200, 'hasil' => 'success', 'awal' => 'sukses']],
            'J29 Sudah success, provider pending' => [['status' => 409, 'pesan' => 'Status pembayaran diterima bertentangan; tinjau manual.', 'ubah' => ['transaction_status' => 'pending'], 'awal' => 'sukses']],
            'J30 Percobaan lain sudah success' => [['status' => 409, 'pesan' => 'Riwayat pembayaran bertentangan.', 'awal' => 'baru_sukses']],
            'J31 Ada percobaan pending lain' => [['status' => 409, 'pesan' => 'Riwayat pembayaran bertentangan.', 'awal' => 'baru_pending']],
            'J32 Status pesanan berubah' => [['status' => 409, 'pesan' => 'Status pesanan berubah.', 'saat' => 'order_ready']],
            'J33 Metode bukan QRIS' => [['status' => 503, 'pesan' => 'Konfigurasi pencatatan tidak valid.', 'saat' => 'method_cash']],
            'J34 Kategori kas Penjualan hilang' => [['status' => 503, 'pesan' => 'Konfigurasi pencatatan tidak valid.', 'saat' => 'drop_category']],
            'J35 Kas masuk sudah tercatat' => [['status' => 409, 'pesan' => 'Pemasukan lama tidak konsisten.', 'saat' => 'ledger']],
            'J36 Transaksi expire' => [['status' => 200, 'hasil' => 'expired', 'ubah' => ['transaction_status' => 'expire']]],
            'J37 Expire untuk percobaan yang sudah expired' => [['status' => 200, 'hasil' => 'expired', 'ubah' => ['transaction_status' => 'expire'], 'awal' => 'expired']],
            'J38 Masih menunggu' => [['status' => 200, 'hasil' => 'pending', 'ubah' => ['transaction_status' => 'pending']]],
            'J39 Status tidak dikenal' => [['status' => 202, 'hasil' => 'pending', 'ubah' => ['transaction_status' => 'deny']]],
            'J40 Success lalu provider status tak dikenal' => [['status' => 409, 'pesan' => 'Status pembayaran diterima bertentangan; tinjau manual.', 'ubah' => ['transaction_status' => 'deny'], 'awal' => 'sukses']],
            'J41 Expire setelah percobaan lain dibuat' => [['status' => 409, 'pesan' => 'Riwayat pembayaran bertentangan.', 'ubah' => ['transaction_status' => 'expire'], 'awal' => 'baru_pending']],
        ];
    }

    #[DataProvider('jalur')]
    public function test_jalur(array $kasus): void
    {
        $this->kasir = qrisPaymentUser();
        Http::fake(['https://api.sandbox.midtrans.com/v2/*' => fn ($request) => ($this->jawaban)($request)]);
        $this->payment = qrisInitiate($this, $this->kasir);
        $this->siapkanKondisiAwal($kasus['awal'] ?? null);

        $this->jawaban = function ($request) use ($kasus) {
            $this->ubahSaatProviderDipanggil($kasus['saat'] ?? null);
            if ($kasus['koneksi'] ?? false) {
                return Http::failedConnection()($request);
            }
            if (isset($kasus['mentah'])) {
                return Http::response($kasus['mentah'], $kasus['http'] ?? 200);
            }
            $data = qrisProviderStatus($this->payment, $kasus['ubah'] ?? []);

            return Http::response(array_diff_key($data, array_flip($kasus['hapus'] ?? [])));
        };

        $respons = $this->verifikasi($this->payment, $kasus['kanal'] ?? 'reconcile');

        $respons->assertStatus($kasus['status']);
        if (isset($kasus['pesan'])) {
            $respons->assertJsonPath('message', $kasus['pesan']);
        }
        if (isset($kasus['hasil'])) {
            $respons->assertJsonPath('data.payment.status', $kasus['hasil']);
        }
    }

    private function verifikasi(Payment $payment, string $kanal)
    {
        if ($kanal === 'notify') {
            return $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment));
        }

        return $this->actingAs($this->kasir, 'sanctum')
            ->postJson("/api/orders/{$payment->order_id}/payments/{$payment->id}/reconcile");
    }

    /** Membawa pembayaran ke keadaan tertentu lewat endpoint yang sama dengan aplikasi. */
    private function siapkanKondisiAwal(?string $awal): void
    {
        if ($awal === null) {
            return;
        }
        $status = $awal === 'sukses' ? 'settlement' : 'expire';
        $this->jawaban = fn () => Http::response(qrisProviderStatus($this->payment, ['transaction_status' => $status]));
        $this->verifikasi($this->payment, 'reconcile')->assertOk();

        if ($awal === 'baru_pending' || $awal === 'baru_sukses') {
            qrisTokenFake();
            $this->postJson("/api/orders/{$this->payment->order_id}/payments", ['method' => 'qris'])->assertCreated();
        }
        if ($awal === 'baru_sukses') {
            $baru = Payment::latest('id')->first();
            $this->jawaban = fn () => Http::response(qrisProviderStatus($baru));
            $this->verifikasi($baru, 'reconcile')->assertOk();
        }
    }

    /** Meniru perubahan data oleh proses lain, tepat di antara pemeriksaan awal dan transaction. */
    private function ubahSaatProviderDipanggil(?string $saat): void
    {
        match ($saat) {
            'delete_payment' => DB::table('payments')->where('id', $this->payment->id)->delete(),
            'change_reference' => DB::table('payments')->where('id', $this->payment->id)->update(['payment_reference' => 'BERUBAH']),
            'order_ready' => DB::table('orders')->where('id', $this->payment->order_id)->update(['status' => 'ready']),
            'method_cash' => PaymentMethod::query()->whereKey($this->payment->payment_method_id)->update(['type' => 'cash']),
            'drop_category' => CashCategory::query()->where('name', 'Penjualan')->delete(),
            'ledger' => CashTransaction::create(['cash_category_id' => CashCategory::query()->where('name', 'Penjualan')->value('id'),
                'payment_id' => $this->payment->id, 'recorded_by' => $this->kasir->id, 'amount' => 1,
                'description' => 'sudah ada', 'transacted_at' => now()]),
            'db_error' => DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $db): void {
                if (str_starts_with(strtolower($sql), 'insert into `cash_transactions`')) {
                    $db->getPdo()->exec("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'error simulasi'");
                }
            }),
            default => null,
        };
    }
}
