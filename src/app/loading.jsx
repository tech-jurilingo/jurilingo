export default function Loading() {
  return (
    <div className="min-h-screen w-full bg-[#F5F5F0] flex flex-col">
      <div className="w-full h-24 bg-[#005F63] shadow-md" />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-12 space-y-8">
        <div className="h-10 w-64 bg-gray-200 rounded-lg animate-pulse" />
        <div className="h-[360px] w-full bg-gray-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-56 bg-white rounded-xl border border-gray-100 p-6 animate-pulse space-y-4"
            >
              <div className="h-4 bg-gray-200 rounded w-1/3" />
              <div className="h-6 bg-gray-200 rounded w-5/6" />
              <div className="h-4 bg-gray-200 rounded w-full" />
              <div className="h-4 bg-gray-200 rounded w-2/3" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
