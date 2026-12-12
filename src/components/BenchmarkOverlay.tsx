import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BenchmarkReport,
  BenchmarkRowResult,
  BenchmarkSampleBuffer,
  BenchmarkUrlConfig,
  createBenchmarkCameraPoseScratch,
  getBenchmarkScenario,
  readJsHeapMb,
  sampleBenchmarkCameraPose,
  serializeBenchmarkReport,
} from '../game/bench/benchmarkHarness';
import type { MarinaEngine } from '../game/engine';

interface BenchmarkOverlayProps {
  config: BenchmarkUrlConfig;
  engine: MarinaEngine | null;
  isSoftwareGl: boolean;
  onExit: () => void;
}

declare global {
  interface Window {
    __MARINA_BENCH_RESULT__?: BenchmarkReport;
  }
}

/**
 * Deterministic ?bench=1 Performance Harness Overlay.
 * Mounted ONLY when `?bench=1` is present in the URL. Zero overhead in normal gameplay.
 * Steps through every configured quality tier x scenario (foot/car/flyover + 50/100/200 NPCs + 20/40/80 vehicles)
 * using pre-allocated timing buffers and exports reproducible JSON reports.
 */
export const BenchmarkOverlay: React.FC<BenchmarkOverlayProps> = ({
  config,
  engine,
  isSoftwareGl,
  onExit,
}) => {
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState('Ready');
  const [progressPct, setProgressPct] = useState(0);
  const [rows, setRows] = useState<BenchmarkRowResult[]>([]);
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const cancelRef = useRef(false);
  const autoStartedRef = useRef(false);

  const runSuite = useCallback(() => {
    if (!engine || running) return;
    cancelRef.current = false;
    setRunning(true);
    setRows([]);
    setReport(null);
    setProgressPct(0);

    const jobs: Array<{ tier: BenchmarkUrlConfig['tiers'][number]; scenarioIdx: number }> = [];
    for (const tier of config.tiers) {
      for (let i = 0; i < config.scenarios.length; i++) {
        jobs.push({ tier, scenarioIdx: i });
      }
    }

    const totalJobs = Math.max(1, jobs.length);
    const totalFramesPerJob = config.warmupFrames + config.measureFrames;
    const poseScratch = createBenchmarkCameraPoseScratch();
    const samples = new BenchmarkSampleBuffer(config.measureFrames);
    const collectedRows: BenchmarkRowResult[] = [];

    let jobIndex = 0;
    let frameInJob = 0;
    let prevTs = 0;

    const beginJob = (idx: number) => {
      const job = jobs[idx];
      const spec = getBenchmarkScenario(config.scenarios[job.scenarioIdx]);
      engine.setBenchmarkQualityTier(job.tier);
      engine.applyBenchmarkScenario(spec, config.seed + idx * 31);
      sampleBenchmarkCameraPose(spec.cameraPath, 0, poseScratch);
      engine.setBenchmarkPose(poseScratch);
      samples.reset();
      frameInJob = 0;
      prevTs = performance.now();
      setStatusText(`${job.tier.toUpperCase()} · ${spec.label} (${idx + 1}/${totalJobs})`);
    };

    beginJob(0);

    const tick = (now: number) => {
      if (cancelRef.current) {
        engine.clearBenchmarkMode();
        setRunning(false);
        setStatusText('Cancelled');
        return;
      }

      const job = jobs[jobIndex];
      const spec = getBenchmarkScenario(config.scenarios[job.scenarioIdx]);
      const frameDeltaMs = Math.max(0.1, now - prevTs);
      prevTs = now;

      // Advance fixed deterministic camera path cleanly across measure frames
      const measureIdx = Math.max(0, frameInJob - config.warmupFrames);
      const t01 =
        config.measureFrames > 1 ? measureIdx / (config.measureFrames - 1) : 0;
      sampleBenchmarkCameraPose(spec.cameraPath, t01, poseScratch);
      engine.setBenchmarkPose(poseScratch);

      if (frameInJob >= config.warmupFrames) {
        samples.push(frameDeltaMs, engine.getLastCpuSimMs());
      }

      frameInJob++;
      const overallPct = Math.round(
        ((jobIndex + frameInJob / Math.max(1, totalFramesPerJob)) / totalJobs) * 100
      );
      setProgressPct(overallPct);

      if (frameInJob >= totalFramesPerJob) {
        const timing = samples.summarize();
        const stats = engine.getDebugStats();
        const counts = engine.getEntityCounts();
        const row: BenchmarkRowResult = {
          tier: job.tier,
          scenario: spec.id,
          cameraPath: spec.cameraPath,
          npcs: counts.npcs,
          vehicles: counts.vehicles,
          avgFrameMs: timing.avgFrameMs,
          p95FrameMs: timing.p95FrameMs,
          fps: timing.fps,
          avgCpuSimMs: timing.avgCpuSimMs,
          p95CpuSimMs: timing.p95CpuSimMs,
          drawCalls: stats?.drawCalls ?? 0,
          triangles: stats?.triangles ?? 0,
          textures: stats?.textures ?? 0,
          geometries: stats?.geometries ?? 0,
          jsHeapMb: readJsHeapMb(),
          estVramMb: stats?.estVramMb ?? 0,
          isSoftwareGl: stats?.isSoftwareGl ?? isSoftwareGl,
        };
        collectedRows.push(row);
        setRows([...collectedRows]);

        jobIndex++;
        if (jobIndex >= jobs.length) {
          const finalReport: BenchmarkReport = {
            schemaVersion: 1,
            app: 'Marina Nights',
            stage: 'stage0_baseline',
            generatedAtIso: new Date().toISOString(),
            seed: config.seed,
            viewport: {
              width: window.innerWidth,
              height: window.innerHeight,
              dpr: Math.min(window.devicePixelRatio || 1, 2),
            },
            isSoftwareGl,
            userAgent: navigator.userAgent,
            rows: collectedRows,
          };
          window.__MARINA_BENCH_RESULT__ = finalReport;
          setReport(finalReport);
          setRunning(false);
          setProgressPct(100);
          setStatusText(`Complete (${collectedRows.length} scenarios)`);
          engine.clearBenchmarkMode();
          return;
        }
        beginJob(jobIndex);
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }, [config, engine, isSoftwareGl, running]);

  useEffect(() => {
    if (engine && config.autoRun && !autoStartedRef.current) {
      autoStartedRef.current = true;
      runSuite();
    }
    return () => {
      cancelRef.current = true;
    };
  }, [engine, config.autoRun, runSuite]);

  const handleExportJson = () => {
    if (!report) return;
    const blob = new Blob([serializeBenchmarkReport(report)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marina-nights-bench-${report.stage}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-x-4 top-4 z-50 pointer-events-auto max-w-5xl mx-auto bg-[#050d16]/94 border border-[#00e5ff]/45 text-[#e6f2f8] font-mono-num text-xs shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#00e5ff]/25">
        <div className="flex items-center gap-3">
          <span className="font-pixel text-[#00e5ff] text-xs">BENCHMARK HARNESS (?bench=1)</span>
          <span className="text-[#9cb5c4]">{statusText}</span>
          <span className={isSoftwareGl ? 'text-amber-300' : 'text-emerald-300'}>
            {isSoftwareGl ? 'SoftGL' : 'HW GPU'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!engine || running}
            onClick={runSuite}
            className="px-2.5 py-1 bg-[#00e5ff] disabled:opacity-40 text-[#04101a] font-pixel text-[10px] cursor-pointer"
          >
            {running ? `${progressPct}%` : 'RE-RUN SUITE'}
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={handleExportJson}
            className="px-2.5 py-1 bg-[#ffd166] disabled:opacity-35 text-[#04101a] font-pixel text-[10px] cursor-pointer"
          >
            EXPORT JSON
          </button>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              engine?.clearBenchmarkMode();
              onExit();
            }}
            className="px-2.5 py-1 border border-white/25 text-[#cfe4ee] hover:text-white text-[10px] cursor-pointer"
          >
            EXIT
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1 bg-[#0e2033]">
        <div
          className="h-full bg-[#00e5ff] transition-all duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Results Table */}
      <div className="max-h-[44vh] overflow-auto">
        <table className="w-full text-left border-collapse tabular-nums text-[11px]">
          <thead className="sticky top-0 bg-[#081624] text-[#8aa4b5] border-b border-white/10">
            <tr>
              <th className="px-2.5 py-1.5">Tier</th>
              <th className="px-2.5 py-1.5">Scenario</th>
              <th className="px-2 py-1.5 text-right">NPC/Veh</th>
              <th className="px-2 py-1.5 text-right">Avg ms</th>
              <th className="px-2 py-1.5 text-right">p95 ms</th>
              <th className="px-2 py-1.5 text-right">Sim ms</th>
              <th className="px-2 py-1.5 text-right">Calls</th>
              <th className="px-2 py-1.5 text-right">Tris</th>
              <th className="px-2 py-1.5 text-right">Tex</th>
              <th className="px-2 py-1.5 text-right">Heap MB</th>
              <th className="px-2.5 py-1.5 text-right">VRAM MB</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={`${r.tier}-${r.scenario}`}
                className="border-b border-white/5 hover:bg-white/5"
              >
                <td className="px-2.5 py-1 uppercase text-[#00e5ff] font-semibold">{r.tier}</td>
                <td className="px-2.5 py-1">{r.scenario}</td>
                <td className="px-2 py-1 text-right text-[#9cb5c4]">
                  {r.npcs}/{r.vehicles}
                </td>
                <td className="px-2 py-1 text-right">{r.avgFrameMs.toFixed(2)}</td>
                <td className="px-2 py-1 text-right">{r.p95FrameMs.toFixed(2)}</td>
                <td className="px-2 py-1 text-right">{r.avgCpuSimMs.toFixed(2)}</td>
                <td className="px-2 py-1 text-right">{r.drawCalls}</td>
                <td className="px-2 py-1 text-right">{r.triangles.toLocaleString('en-US')}</td>
                <td className="px-2 py-1 text-right">{r.textures}</td>
                <td className="px-2 py-1 text-right">
                  {r.jsHeapMb !== null ? r.jsHeapMb.toFixed(1) : 'N/A'}
                </td>
                <td className="px-2.5 py-1 text-right">{r.estVramMb.toFixed(1)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-3 text-center text-[#8aa4b5]">
                  Running warmup &amp; deterministic camera captures...
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
