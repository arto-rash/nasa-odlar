// Shown the moment a section is clicked, while the server prepares it; it also lets
// Next.js prefetch the sections from the sidebar links.
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="space-y-2.5">
        <div className="skeleton h-9 w-72 rounded-lg" />
        <div className="skeleton h-4 w-[min(560px,90%)] rounded" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[92px] rounded-xl" />
        ))}
      </div>
      <div className="skeleton h-[320px] rounded-xl" />
      <div className="skeleton h-[220px] rounded-xl" />
    </div>
  );
}
