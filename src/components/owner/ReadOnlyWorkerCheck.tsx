import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldCheck } from 'lucide-react';

/** Owner-only, one-off trigger for the inspection-only browser worker. Not scheduled. */
export default function ReadOnlyWorkerCheck() {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<string>('');
  const run = async () => {
    setBusy(true); setOut('');
    const { data, error } = await supabase.functions.invoke('browser-worker-readonly', { body: {} });
    setOut(error ? `Error: ${error.message}` : JSON.stringify(data, null, 2));
    setBusy(false);
  };
  return (
    <div className="rounded-md border p-3 space-y-2">
      <Button variant="outline" onClick={run} disabled={busy} data-testid="run-readonly-worker">
        {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-1" />}Run read-only worker check
      </Button>
      {out && <pre className="text-xs whitespace-pre-wrap break-all bg-muted p-2 rounded" data-testid="readonly-worker-result">{out}</pre>}
    </div>
  );
}
