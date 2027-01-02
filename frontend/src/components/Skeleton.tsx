interface SkeletonProps {
  className?: string
}

export function Skeleton({ className = 'h-4 w-24' }: SkeletonProps) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-secondary ${className}`} />
}
