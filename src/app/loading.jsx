export default function Loading() {
  return (
    <div className="min-h-screen w-full bg-[#F5F5F0] flex flex-col">
      <div className="w-full h-24 bg-[#005F63] shadow-md" />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-12 space-y-8">
        <div className="h-10 w-64 rounded-lg jl-shimmer" />
        <div className="h-[360px] w-full rounded-2xl jl-shimmer" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-56 bg-white rounded-xl border border-gray-100 p-6 space-y-4 shadow-sm"
            >
              <div className="h-4 rounded w-1/3 jl-shimmer" />
              <div className="h-6 rounded w-5/6 jl-shimmer" />
              <div className="h-4 rounded w-full jl-shimmer" />
              <div className="h-4 rounded w-2/3 jl-shimmer" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
