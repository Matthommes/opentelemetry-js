import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { TracerProvider, BatchSpanProcessor } from '@opentelemetry/sdk-trace';
window.setup = ({ url, payload }) => {
  window.previous?.shutdown();
  const exporter = new OTLPTraceExporter({ url });
  const processor = new BatchSpanProcessor({ exporter, maxExportBatchSize: 2000, maxQueueSize: 2000, scheduledDelayMillis: 600000 });
  const provider = new TracerProvider({ spanProcessors: [processor] });
  const tracer = provider.getTracer('t');
  const text = n => { let s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
  const add = (count, size) => { for (let i = 0; i < count; i++) tracer.startSpan('s' + i, { attributes: { v: text(size) } }).end(); };
  if (payload === 'small') add(20, 100);
  if (payload === 'medium') add(100, 700);
  if (payload === 'large') add(512, 700);
  if (payload === 'kb1') add(512, 1000);
  if (payload === 'kb07') add(512, 700);
  if (payload === 'oversizedFirst') { add(1, 80000); add(20, 100); }
  window.flush = () => provider.forceFlush();
  window.previous = provider;
};
