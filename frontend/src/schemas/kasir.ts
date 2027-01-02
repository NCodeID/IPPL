import { z } from 'zod'

export const MAX_CART_QUANTITY = 99

export const orderFormSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(1, 'Nama pelanggan wajib diisi.')
    .max(80, 'Nama pelanggan maksimal 80 karakter.'),
  note: z.string().trim().max(500, 'Catatan maksimal 500 karakter.'),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(MAX_CART_QUANTITY),
      }),
    )
    .min(1, 'Pilih minimal 1 menu terlebih dahulu.'),
})

export type OrderFormValues = z.infer<typeof orderFormSchema>
