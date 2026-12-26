import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function TableSkeleton({ rows = 6, columns = 6, className }: { rows?: number; columns?: number; className?: string }) {
  return (
    <div className={cn("w-full", className)} aria-hidden="true">
      <div className="flex gap-4 border-b border-border px-4 py-3">
        {Array.from({ length: columns }).map((_, index) => (
          <Skeleton key={index} className="h-3 min-w-0 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-0">
          {Array.from({ length: columns }).map((_, column) => (
            <Skeleton
              key={column}
              className={cn("h-4 min-w-0 flex-1", column === 0 && "max-w-48", column > 1 && "max-w-28")}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton({ cards = 4, rows = 7, columns = 6, className }: { cards?: number; rows?: number; columns?: number; className?: string }) {
  return (
    <div className={cn("space-y-4", className)} aria-hidden="true">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
      {cards > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: cards }).map((_, index) => (
            <div key={index} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-32" />
              <Skeleton className="h-3 w-40 max-w-full" />
            </div>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-36" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
        <TableSkeleton rows={rows} columns={columns} />
      </div>
    </div>
  )
}

export function AppSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div className="min-h-screen bg-background" role="status" aria-label={label} aria-live="polite">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-e border-border bg-card p-4 lg:block" aria-hidden="true">
          <div className="mb-6 flex items-center gap-3">
            <Skeleton className="size-10 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 rounded-lg px-2 py-2">
                <Skeleton className="size-4 shrink-0" />
                <Skeleton className="h-3 flex-1" />
              </div>
            ))}
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex h-14 items-center justify-between border-b border-border bg-card px-4" aria-hidden="true">
            <Skeleton className="h-8 w-36" />
            <div className="flex items-center gap-2">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-8 w-24" />
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl p-4 sm:p-6">
            <PageSkeleton />
          </main>
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}
