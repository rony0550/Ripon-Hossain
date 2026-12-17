'use client';

import dynamic from 'next/dynamic';

const WaFlowApp = dynamic(() => import('@/components/WaFlowApp'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-slate-600">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        <p className="text-sm font-medium">Loading WaFlow Workspace...</p>
      </div>
    </div>
  ),
});

export default function HomePage() {
  return <WaFlowApp />;
}
