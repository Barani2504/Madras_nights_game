import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BenchmarkReport,
  BenchmarkRowResult,
  BenchmarkSampleBuffer,
  BenchmarkUrlConfig,
  createBenchmarkCameraPoseScratch,
  formatScreenshotFilename,
  getBenchmarkScenario,
  readJsHeapMb,
  sampleBenchmarkCameraPose,
  SCREENSHOT_SPOTS,
  ScreenshotCaptureEntry,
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
    __MARINA_SCREENSHOTS__?: ScreenshotCaptureEntry[];
  }
}

function triggerDownloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Deterministic ?bench=1 Performance & ?bench=1&shot=1 Screenshot Harness Overlay.
 * Mounted ONLY when `?bench=1` is present in the URL. Zero overhead in normal gameplay.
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
  const [shots, setShots] = useState<ScreenshotCaptureEntry[]>([]);
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const cancelRef = useRef(false);
  const autoStartedRef = useRef(false);
  const runningRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);

  const runScreenshotSuite = useCallback(() => {
    if (!engine || runningRef.current) return;
    cancelRef.current = false;
    runningRef.current = true;
    setRunning(true);
    setRows([]);
    setShots([]);
    setReport(null);
    setProgressPct(0);

    const jobs: Array<{ tier: BenchmarkUrlConfig['tiers'][number]; spotIdx: number }> = [];
    for (const tier of config.tiers) {
      for (let i = 0; i < SCREENSHOT_SPOTS.length; i++) {
        jobs.push({ tier, spotIdx: i });
      }
    }

    const totalJobs = Math.max(1, jobs.length);
    const warmup = Math.max(8, Math.min(config.warmupFrames, 24));
    const measure = Math.max(12, Math.min(config.measureFrames, 36));
    const totalFramesPerJob = warmup + measure;
    const samples = new BenchmarkSampleBuffer(measure);
    const collectedShots: ScreenshotCaptureEntry[] = [];
    const collectedRows: BenchmarkRowResult[] = [];

    let jobIndex = 0;
    let frameInJob = 0;
    let prevTs = 0;

    const beginJob = (idx: number) => {
      const job = jobs[idx];
      const spot = SCREENSHOT_SPOTS[job.spotIdx];
      engine.setBenchmarkQualityTier(job.tier);
      engine.applyScreenshotSpot(spot, config.seed + idx * 41);
      samples.reset();
      frameInJob = 0;
      prevTs = performance.now();
      setStatusText(`SHOT ${job.tier.toUpperCase()} · ${spot.id} (${idx + 1}/${totalJobs})`);
    };

    const tick = (now: number) => {
      if (cancelRef.current) {
        rafIdRef.current = null;
        runningRef.current = false;
        engine.clearBenchmarkMode();
        setRunning(false);
        setStatusText('Cancelled');
        return;
      }

      const job = jobs[jobIndex];
      const spot = SCREENSHOT_SPOTS[job.spotIdx];
      const frameDeltaMs = Math.max(0.1, now - prevTs);
      prevTs = now;

      engine.setBenchmarkPose(spot.pose);
      if (frameInJob >= warmup) {
        samples.push(frameDeltaMs, engine.getLastCpuSimMs());
      }

      frameInJob++;
      setProgressPct(
        Math.round(((jobIndex + frameInJob / Math.max(1, totalFramesPerJob)) / totalJobs) * 100)
      );

      if (frameInJob >= totalFramesPerJob) {
        const timing = samples.summarize();
        const stats = engine.getDebugStats();
        const counts = engine.getEntityCounts();
        const dataUrl = engine.captureFramePng();
        const filename = formatScreenshotFilename(job.tier, spot.id);

        const entry: ScreenshotCaptureEntry = {
          tier: job.tier,
          spotId: spot.id,
          label: spot.label,
          filename,
          dataUrl,
          avgFrameMs: timing.avgFrameMs,
          p95FrameMs: timing.p95FrameMs,
          drawCalls: stats?.drawCalls ?? 0,
          triangles: stats?.triangles ?? 0,
          estVramMb: stats?.estVramMb ?? 0,
          exposureInfo: stats?.exposureInfo ?? 'N/A',
        };
        collectedShots.push(entry);
        setShots([...collectedShots]);

        collectedRows.push({
          tier: job.tier,
          scenario: 'foot',
          cameraPath: 'foot',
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
        });

        jobIndex++;
        if (jobIndex >= jobs.length) {
          const finalReport: BenchmarkReport = {
            schemaVersion: 1,
            app: 'Marina Nights',
            stage: 'stage1_screenshot_harness',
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
          window.__MARINA_SCREENSHOTS__ = collectedShots;
          rafIdRef.current = null;
          runningRef.current = false;
          setReport(finalReport);
          setRunning(false);
          setProgressPct(100);
          setStatusText(`Captured ${collectedShots.length} PNGs across ${config.tiers.join('/')}`);
          engine.clearBenchmarkMode();
          return;
        }
        beginJob(jobIndex);
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    const start = () => {
      if (cancelRef.current) {
        runningRef.current = false;
        setRunning(false);
        return;
      }
      beginJob(0);
      rafIdRef.current = requestAnimationFrame(tick);
    };
    if (SCREENSHOT_SPOTS.some((s) => s.mode === 'macro')) {
      setStatusText('Loading Greater Chennai geodata...');
      void engine.ensureChennaiMacroLoaded().finally(start);
    } else {
      start();
    }
  }, [config, engine, isSoftwareGl]);

  const runSuite = useCallback(() => {
    if (config.shotMode) {
      runScreenshotSuite();
      return;
    }
    if (!engine || runningRef.current) return;
    cancelRef.current = false;
    runningRef.current = true;
    setRunning(true);
    setRows([]);
    setShots([]);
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

    const tick = (now: number) => {
      if (cancelRef.current) {
        rafIdRef.current = null;
        runningRef.current = false;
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
            stage: 'stage1_artifact_fixes',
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
          rafIdRef.current = null;
          runningRef.current = false;
          setReport(finalReport);
          setRunning(false);
          setProgressPct(100);
          setStatusText(`Complete (${collectedRows.length} scenarios)`);
          engine.clearBenchmarkMode();
          return;
        }
        beginJob(jobIndex);
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    const start = () => {
      if (cancelRef.current) {
        runningRef.current = false;
        setRunning(false);
        return;
      }
      beginJob(0);
      rafIdRef.current = requestAnimationFrame(tick);
    };
    if (config.scenarios.some((id) => getBenchmarkScenario(id).mode === 'macro')) {
      setStatusText('Loading Greater Chennai geodata...');
      void engine.ensureChennaiMacroLoaded().finally(start);
    } else {
      start();
    }
  }, [config, engine, isSoftwareGl, runScreenshotSuite]);

  useEffect(() => {
    cancelRef.current = false;
    if (engine && config.autoRun && !autoStartedRef.current) {
      autoStartedRef.current = true;
      runSuite();
    }
    return () => {
      cancelRef.current = true;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      runningRef.current = false;
      autoStartedRef.current = false;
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

  const handleDownloadAllPngs = () => {
    shots.forEach((shot, i) => {
      if (!shot.dataUrl) return;
      window.setTimeout(() => {
        if (shot.dataUrl) triggerDownloadDataUrl(shot.dataUrl, shot.filename);
      }, i * 160);
    });
  };

  return (
    <div className="fixed inset-x-4 top-4 z-50 pointer-events-auto max-w-5xl mx-auto bg-[#050d16]/94 border border-[#00e5ff]/45 text-[#e6f2f8] font-mono-num text-xs shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#00e5ff]/25">
        <div className="flex items-center gap-3">
          <span className="font-pixel text-[#00e5ff] text-xs">
            {config.shotMode ? 'SCREENSHOT HARNESS (?bench=1&shot=1)' : 'BENCHMARK HARNESS (?bench=1)'}
          </span>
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
            {running ? `${progressPct}%` : config.shotMode ? 'RE-CAPTURE PNGs' : 'RE-RUN SUITE'}
          </button>
          {config.shotMode && (
            <button
              type="button"
              disabled={shots.length === 0 || running}
              onClick={handleDownloadAllPngs}
              className="px-2.5 py-1 bg-emerald-400 disabled:opacity-35 text-[#04101a] font-pixel text-[10px] cursor-pointer"
            >
              SAVE ALL PNGs ({shots.length})
            </button>
          )}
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

      {/* Screenshot Gallery (?bench=1&shot=1) */}
      {config.shotMode ? (
        <div className="max-h-[62vh] overflow-auto p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {shots.map((shot) => (
            <div
              key={`${shot.tier}-${shot.spotId}`}
              className="border border-white/15 bg-[#081523] p-2 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-[#00e5ff] font-bold uppercase">{shot.tier}</span>
                <span className="text-slate-300 truncate">{shot.spotId}</span>
              </div>
              {shot.dataUrl ? (
                <img
                  src={shot.dataUrl}
                  alt={`${shot.tier} ${shot.label}`}
                  className="w-full h-28 object-cover border border-white/10"
                />
              ) : (
                <div className="w-full h-28 flex items-center justify-center bg-black/50 text-slate-400 text-[10px]">
                  Canvas PNG unavailable
                </div>
              )}
              <div className="text-[10px] text-[#9cb5c4] tabular-nums flex justify-between">
                <span>
                  {shot.avgFrameMs.toFixed(1)}ms (p95 {shot.p95FrameMs.toFixed(1)})
                </span>
                <span>
                  {shot.drawCalls} dc · {Math.round(shot.triangles / 1000)}k tri
                </span>
              </div>
              <div className="text-[9.5px] text-amber-200/90 truncate">{shot.exposureInfo}</div>
              {shot.dataUrl && (
                <button
                  type="button"
                  onClick={() => shot.dataUrl && triggerDownloadDataUrl(shot.dataUrl, shot.filename)}
                  className="mt-0.5 px-2 py-1 border border-[#00e5ff]/40 text-[#00e5ff] hover:bg-[#00e5ff]/15 text-[10px] cursor-pointer"
                >
                  DOWNLOAD {shot.filename}
                </button>
              )}
            </div>
          ))}
          {shots.length === 0 && (
            <div className="col-span-full py-6 text-center text-[#8aa4b5]">
              Capturing 5 fixed camera spots across {config.tiers.join(' / ')}...
            </div>
          )}
        </div>
      ) : (
        /* Performance Benchmark Results Table (?bench=1) */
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
      )}
    </div>
  );
};
