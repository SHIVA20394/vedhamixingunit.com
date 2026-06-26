import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Lock, Settings as SettingsIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';

const ADMIN_PIN = '4789';
const SETTINGS_DEFAULTS = {
  download_limit: '2',
  upload_image_quality: '40',
  download_image_quality: '70',
  face_recognition_enabled: 'true',
};
const suffixKey = (k: string, panel: number) => `${k}_p${panel}`;

const AdminSettings = () => {
  const panel = (() => {
    const p = Number(new URLSearchParams(window.location.search).get('panel'));
    return p === 2 ? 2 : 1;
  })();
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [settings, setSettings] = useState(SETTINGS_DEFAULTS);
  const [saving, setSaving] = useState(false);

  const handlePinSubmit = () => {
    if (pin === ADMIN_PIN) {
      setAuthenticated(true);
      setPinError(false);
    } else {
      setPinError(true);
      setPin('');
    }
  };

  const fetchSettings = useCallback(async () => {
    const keys = Object.keys(SETTINGS_DEFAULTS).map((k) => suffixKey(k, panel));
    const { data } = await supabase
      .from('site_settings')
      .select('key, value')
      .in('key', keys);
    const next = { ...SETTINGS_DEFAULTS };
    data?.forEach((item) => {
      const base = item.key.replace(/_p\d+$/, '');
      if (base in next) next[base as keyof typeof SETTINGS_DEFAULTS] = item.value;
    });
    setSettings(next);
  }, [panel]);

  useEffect(() => {
    if (authenticated) fetchSettings();
  }, [authenticated, fetchSettings]);

  const saveSetting = async (key: keyof typeof SETTINGS_DEFAULTS, value: string) => {
    const fullKey = suffixKey(key, panel);
    const { data: existing } = await supabase
      .from('site_settings')
      .select('id')
      .eq('key', fullKey)
      .maybeSingle();
    if (existing) {
      return supabase.from('site_settings').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id);
    }
    return supabase.from('site_settings').insert({ key: fullKey, value });
  };

  const saveSettings = async () => {
    setSaving(true);
    const safe = { ...settings, download_limit: String(Math.max(0, Number(settings.download_limit) || 0)) };
    const results = await Promise.all(
      Object.entries(safe).map(([k, v]) => saveSetting(k as keyof typeof SETTINGS_DEFAULTS, v))
    );
    const failed = results.find((r) => r.error);
    setSaving(false);
    if (failed?.error) {
      toast({ title: 'Save failed', description: failed.error.message, variant: 'destructive' });
      return;
    }
    setSettings(safe);
    toast({ title: 'Settings saved!' });
  };

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-card rounded-xl p-8 w-full max-w-sm text-center space-y-6"
        >
          <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-accent" />
          </div>
          <div>
            <h2 className="font-display text-2xl text-foreground mb-1">Admin Access</h2>
            <p className="text-muted-foreground text-sm font-body">Enter 4-digit PIN to continue</p>
          </div>
          <div className="space-y-3">
            <Input
              type="password"
              maxLength={4}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="• • • •"
              value={pin}
              onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setPinError(false); }}
              onKeyDown={(e) => e.key === 'Enter' && handlePinSubmit()}
              className={`text-center text-2xl tracking-[0.5em] font-mono ${pinError ? 'border-destructive' : ''}`}
            />
            {pinError && <p className="text-destructive text-sm font-body">Incorrect PIN</p>}
            <Button onClick={handlePinSubmit} disabled={pin.length !== 4} className="w-full">
              Unlock
            </Button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/50 bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container max-w-2xl py-4 flex items-center gap-3">
          <a href={panel === 2 ? '/admin2' : '/admin'} className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </a>
          <SettingsIcon className="w-5 h-5 text-accent" />
          <h1 className="font-display text-xl text-foreground">Admin Settings — Panel {panel}</h1>
        </div>
      </header>

      <div className="container max-w-2xl py-10">
        <div className="glass-card rounded-xl p-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="download-limit">No. of downloads</Label>
              <Input
                id="download-limit"
                type="number"
                min="0"
                value={settings.download_limit}
                onChange={(e) => setSettings((p) => ({ ...p, download_limit: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Upload image quality</Label>
              <Select
                value={settings.upload_image_quality}
                onValueChange={(v) => setSettings((p) => ({ ...p, upload_image_quality: v }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="20">Low — 20%</SelectItem>
                  <SelectItem value="40">Low — 40%</SelectItem>
                  <SelectItem value="70">Medium — 70%</SelectItem>
                  <SelectItem value="90">High — 90%</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Download image quality</Label>
              <Select
                value={settings.download_image_quality}
                onValueChange={(v) => setSettings((p) => ({ ...p, download_image_quality: v }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="20">Low — 20%</SelectItem>
                  <SelectItem value="40">Low — 40%</SelectItem>
                  <SelectItem value="70">Medium — 70%</SelectItem>
                  <SelectItem value="90">High — 90%</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <Label htmlFor="face-recognition">Face recognition</Label>
              <Switch
                id="face-recognition"
                checked={settings.face_recognition_enabled === 'true'}
                onCheckedChange={(c) => setSettings((p) => ({ ...p, face_recognition_enabled: String(c) }))}
              />
            </div>
          </div>
          <Button onClick={saveSettings} disabled={saving} className="w-full">
            {saving ? 'Saving...' : `Save Settings for Panel ${panel}`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default AdminSettings;
