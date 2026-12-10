/** Placeholders in the shape of what is loading, so the page does not jump when data arrives. */
export function Skeleton({ className = "" }) {
    return <span aria-hidden="true" className={`skeleton block ${className}`}/>;
}
/** Rows shaped like the bills table: date, person, shop, category, amount, status. */
export function TableSkeleton({ rows = 5 }) {
    return (<div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (<div key={i} className="flex items-center gap-6 px-5 py-[18px]">
          <Skeleton className="hidden h-3.5 w-16 sm:block"/>
          <Skeleton className="hidden h-3.5 w-20 md:block"/>
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/5 max-w-[260px]"/>
            <Skeleton className="h-3 w-2/5 max-w-[160px]"/>
          </div>
          <Skeleton className="hidden h-6 w-24 rounded-md lg:block"/>
          <Skeleton className="h-4 w-20"/>
          <Skeleton className="hidden h-6 w-28 rounded-md sm:block"/>
        </div>))}
    </div>);
}
export function ListSkeleton({ rows = 4 }) {
    return (<div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (<div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="size-9 shrink-0 rounded-lg"/>
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5"/>
            <Skeleton className="h-3 w-1/4"/>
          </div>
          <Skeleton className="h-4 w-20"/>
        </div>))}
    </div>);
}
