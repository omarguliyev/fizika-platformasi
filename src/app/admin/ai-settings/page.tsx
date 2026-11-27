"use client";

import { useState, useEffect } from "react"

export default function AdminAISettings() {
  const [settings, setSettings] = useState({
    provider: "google",
    model: "gemini-3.8-flash",
    temperature: 0.7,
    maxTokens: 1000,
    systemPrompt: "",
    geminiApiKeyConfigured: false,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Süni intellekt ayarlarını əldə et
  useEffect(() => {
    const fetchSettings = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/ai-settings");

        if (!response.ok) {
          throw new Error("Süni intellekt ayarlarını əldə etmək mümkün olmadı");
        }

        const data = await response.json();

        setSettings((previous) => ({ ...previous, ...data }));
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "Süni intellekt ayarlarını yükləmək mümkün olmadı"
        );

        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  // Form sahələrinin dəyişdirilməsi
  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    setError(null);

    setSettings((prev) => ({
      ...prev,
      [name]: type === "number" ? parseFloat(value) : value,
    }));
  };

  // Formu yadda saxla
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch("/api/ai-settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(settings),
      });

      if (!response.ok) {
        const responseText = await response.text();
        let errorData: { error?: string } = {};
        try {
          errorData = JSON.parse(responseText);
        } catch {
          errorData = {};
        }

        throw new Error(
          errorData.error ||
            `Ayarları yadda saxlamaq olmadı (HTTP ${response.status}). Cavab: ${responseText.slice(0, 300)}`
        );
      }

      const savedSettings = await response.json();
      setSettings((previous) => ({ ...previous, ...savedSettings }));
      setSuccess(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Süni intellekt ayarlarını yadda saxlamaq mümkün olmadı"
      );

      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-6">
        <div className="flex items-center justify-center h-64">
          <h2 className="text-xl font-bold text-foreground">
            Yüklənir...
          </h2>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-6">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">
          Süni İntellekt Ayarları
        </h1>

        <p className="text-sm text-muted-foreground">
          Süni intellekt təminatçısını, modelini, sistem promptunu və
          digər parametrlərini idarə edin
        </p>
      </div>

      {success && (
        <div className="mb-4 p-4 rounded-lg border border-success/20 bg-surface-success text-success">
          Ayarlar uğurla yadda saxlanıldı!
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Süni intellekt təminatçısı */}
        <div className="bg-surface rounded-xl shadow-md border border-input p-6">
          <h3 className="text-lg font-bold text-foreground mb-4">
            Süni İntellekt Təminatçısı
          </h3>

          <div className="space-y-4">
            <div className="flex items-center space-x-3 p-4 bg-surface-muted rounded-lg">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-muted text-muted-foreground">
                🤖
              </div>

              <div>
                <h4 className="font-semibold text-foreground">
                  Google Gemini — aktiv
                </h4>

                <p className="text-sm text-muted-foreground">
                  Gemini API istifadə olunur
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Model ayarları */}
        <div className="bg-surface rounded-xl shadow-md border border-input p-6">
          <h3 className="text-lg font-bold text-foreground mb-4">
            Model Ayarları
          </h3>

          <div className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  AI təminatçısı
                </label>

                <p className="rounded-lg border border-input bg-surface-muted px-4 py-2 text-foreground">
                  Google Gemini
                </p>

                <p className="mt-1 text-xs text-muted-foreground">
                  Google AI Studio API açarından istifadə edin. Açar yalnız server mühitində saxlanılır.
                </p>
                <p className={`mt-2 text-sm ${settings.geminiApiKeyConfigured ? "text-success" : "text-warning"}`}>
                  Gemini API açarı {settings.geminiApiKeyConfigured ? "serverdə konfiqurasiya edilib." : "serverdə tapılmadı."}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Açarı .env.local faylında GEMINI_API_KEY kimi qeyd edin, sonra tətbiqi yenidən başladın. Açarı admin formasına və ya brauzerə daxil etməyin.
                </p>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-sm text-accent underline hover:decoration-accent"
                >
                  Google AI Studio-da API açarlarını idarə et
                </a>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  Model
                </label>

                <select
                  name="model"
                  value={settings.model}
                  onChange={handleInputChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <option value="gemini-3.8-flash">
                    Gemini 3.8 Flash
                  </option>
                  <option value="gemini-3.1-flash-lite">
                    Gemini 3.1 Flash-Lite
                  </option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Seçilmiş model 503 xətası verərsə, sistem avtomatik digər Gemini modelini sınayacaq.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  Maksimum cavab uzunluğu
                </label>

                <input
                  type="number"
                  name="maxTokens"
                  value={settings.maxTokens}
                  onChange={handleInputChange}
                  min="1"
                  max="32768"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  Temperatur
                </label>

                <input
                  type="number"
                  name="temperature"
                  value={settings.temperature}
                  onChange={handleInputChange}
                  min="0"
                  max="2"
                  step="0.1"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  Top-p
                </label>

                <input
                  type="number"
                  value={0.9}
                  onChange={() => {}}
                  min="0"
                  max="1"
                  step="0.01"
                  disabled
                  className="w-full rounded-md border border-input bg-surface-muted px-3 py-2 text-sm shadow-sm transition-colors text-muted-foreground cursor-not-allowed"
                />

                <p className="mt-1 text-xs text-muted-foreground">
                  Bu parametr hazırda istifadə olunmur.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sistem promptu */}
        <div className="bg-surface rounded-xl shadow-md border border-input p-6">
          <h3 className="text-lg font-bold text-foreground mb-4">
            Sistem Promptu
          </h3>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground mb-2">
              Süni intellekt köməkçisinin davranışını və cavab üslubunu
              müəyyən edən əsas təlimat.
            </p>

            <textarea
              name="systemPrompt"
              value={settings.systemPrompt}
              onChange={handleInputChange}
              rows={6}
              placeholder="Fizika Olimpiadasına hazırlıq üzrə ixtisaslaşmış süni intellekt köməkçisi..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
            />

            <div className="flex items-center">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving
                  ? "Yadda saxlanılır..."
                  : "AI ayarlarını yadda saxla"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
