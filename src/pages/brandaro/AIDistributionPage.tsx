import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Brain, Zap, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

type DistributionResult = {
  distributed: number;
  total_unassigned?: number;
  by_tier?: { hot: number; warm: number; cold: number };
  va_loads?: Record<string, number>;
  message?: string;
  errors?: { lead_id?: string; stage: string; error: string }[];
};

export default function AIDistributionPage() {
  const { toast } = useToast();
  const [language, setLanguage] = useState<'spanish' | 'english'>('spanish');
  const [distributing, setDistributing] = useState(false);
  const [result, setResult] = useState<DistributionResult | null>(null);

  const runDistribution = async () => {
    setDistributing(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('brandaro-auto-distribute', {
        body: { language, max_per_va: 20 },
      });
      if (error) throw error;
      const res = data as DistributionResult;
      setResult(res);
      if (res.errors?.length) {
        toast({
          title: 'Distribution completed with errors',
          description: `${res.distributed} assigned; ${res.errors.length} errors: ${res.errors[0].error}`,
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Distribution complete',
          description: `${res.distributed} reviewed leads distributed. ${res.message || ''}`,
        });
      }
    } catch (error: any) {
      toast({ title: 'Distribution failed', description: error.message, variant: 'destructive' });
    } finally {
      setDistributing(false);
    }
  };

  const vaCount = Object.keys(result?.va_loads || {}).filter((id) => (result?.va_loads?.[id] || 0) > 0).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Brain className="h-6 w-6 text-primary" /> Automated AI Distribution
        </h1>
        <p className="text-sm text-muted-foreground">
          Load-balanced assignment of reviewed, callable master leads
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">Auto-Distribution Mode</CardTitle>
              <CardDescription>
                Automatic mode stays OFF. Reconciliation never releases leads for calling or distribution.
              </CardDescription>
            </div>
            <Switch checked={false} disabled aria-label="Auto-distribution disabled" />
          </div>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-500" /> How Distribution Works
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-start gap-3">
            <Badge className="bg-primary/20 text-primary text-xs shrink-0 mt-0.5">1</Badge>
            <p>Only reviewed, callable, unsuppressed leads with valid phones are eligible.</p>
          </div>
          <div className="flex items-start gap-3">
            <Badge className="bg-primary/20 text-primary text-xs shrink-0 mt-0.5">2</Badge>
            <p>Spanish includes confirmed and probable Spanish; English never includes unknown-language leads.</p>
          </div>
          <div className="flex items-start gap-3">
            <Badge className="bg-primary/20 text-primary text-xs shrink-0 mt-0.5">3</Badge>
            <p>One representative wins each assignment; simultaneous runs cannot overwrite one another.</p>
          </div>
          <div className="flex items-start gap-3">
            <Badge className="bg-primary/20 text-primary text-xs shrink-0 mt-0.5">4</Badge>
            <p>Rejected, closed, missing-phone, and quarantined leads stay out of distribution.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Run Distribution Now</CardTitle>
          <CardDescription>
            Manually assign up to 20 eligible leads per active VA. No call or message is sent.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <Select value={language} onValueChange={(value: 'spanish' | 'english') => setLanguage(value)}>
              <SelectTrigger className="w-56" aria-label="Distribution language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="spanish">Spanish confirmed + probable</SelectItem>
                <SelectItem value="english">English confirmed only</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={runDistribution} disabled={distributing} className="gap-2" size="lg">
              {distributing ? (
                <><RefreshCw className="h-4 w-4 animate-spin" /> Distributing...</>
              ) : (
                <><Zap className="h-4 w-4" /> Distribute Reviewed Leads</>
              )}
            </Button>
          </div>

          {result && !result.errors?.length && (
            <div className="flex items-center gap-2 text-sm text-emerald-500">
              <CheckCircle2 className="h-4 w-4" />
              {result.distributed} leads distributed across {vaCount} VAs. {result.message || ''}
            </div>
          )}
          {!!result?.errors?.length && (
            <div className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 mt-0.5" />
              <span>{result.distributed} assigned; {result.errors.length} errors. First: {result.errors[0].error}</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
