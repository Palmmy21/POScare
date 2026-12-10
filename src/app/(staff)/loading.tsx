export default function Loading() {
  return (
    <div className="animate-pulse p-4 md:p-6" aria-busy="true" aria-label="กำลังโหลด">
      <div className="mb-2 h-7 w-48 rounded-lg bg-stone-200" />
      <div className="mb-6 h-4 w-72 max-w-full rounded bg-stone-200/70" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-white" />)}
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-14 rounded-2xl bg-white" />)}
      </div>
    </div>
  );
}
