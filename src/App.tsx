import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

type WeatherApiResponse = {
  current: {
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    wind_speed_10m: number;
    precipitation: number;
    weather_code: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
  };
};

type QuickActionTone = "mint" | "blue" | "violet";

type QuickAction = {
  id: string;
  label: string;
  url: string;
  tone: QuickActionTone;
};

const DEFAULT_QUICK_ACTIONS: QuickAction[] = [
  { id: "gmail", label: "Gmail", url: "https://mail.google.com", tone: "mint" },
  { id: "calendar", label: "Calendar", url: "https://calendar.google.com", tone: "blue" },
  { id: "bitbucket", label: "Bitbucket", url: "https://bitbucket.org", tone: "violet" },
  { id: "github", label: "GitHub", url: "https://github.com", tone: "blue" },
  { id: "chatgpt", label: "ChatGPT", url: "https://chatgpt.com", tone: "mint" },
  { id: "gemini", label: "Gemini", url: "https://gemini.google.com", tone: "violet" },
  { id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai", tone: "blue" },
];

function weatherLabel(code: number): string {
  if (code === 0) return "Clear";
  if ([1, 2, 3].includes(code)) return "Partly Cloudy";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55, 56, 57].includes(code)) return "Drizzle";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "Rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
  if ([95, 96, 99].includes(code)) return "Thunder";
  return "Variable";
}

function useLocalStorageState<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initialValue;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return initialValue;
      return JSON.parse(raw) as T;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return;
    }
  }, [key, value]);

  return [value, setValue] as const;
}

function useAnimatedNumber(target: number, duration = 850) {
  const [animated, setAnimated] = useState(target);
  const previousTarget = useRef(target);

  useEffect(() => {
    const startValue = previousTarget.current;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      setAnimated(startValue + (target - startValue) * progress);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    previousTarget.current = target;
    return () => cancelAnimationFrame(raf);
  }, [duration, target]);

  return animated;
}

function parseJakartaHour(hour: string) {
  return new Date(`${hour}:00+07:00`).getTime();
}

function normalizeJournalLines(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .map((line) => line.replace(/^[-*•]\s*/, ""))
    .filter(Boolean);
}

function stripTagPrefix(line: string, tags: string[]) {
  const tagPattern = tags.map((tag) => tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const regex = new RegExp(`^(?:${tagPattern})\\s*[:\\-]\\s*`, "i");
  return line.replace(regex, "").trim();
}

function formatYesterdayDate(baseDate: Date) {
  const yesterday = new Date(baseDate);
  yesterday.setDate(yesterday.getDate() - 1);
  const dd = String(yesterday.getDate()).padStart(2, "0");
  const mm = String(yesterday.getMonth() + 1).padStart(2, "0");
  const yyyy = yesterday.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function buildSgDraft(source: string) {
  const lines = normalizeJournalLines(source);
  const yesterday: string[] = [];
  const today: string[] = [];
  const blockers: string[] = [];

  const yesterdayTags = ["yesterday", "yd", "yday", "done", "completed", "did"];
  const todayTags = ["today", "plan", "next", "todo", "upcoming", "will"];
  const blockerTags = ["blocker", "blocked", "blocking", "impediment", "issue", "risk", "kendala", "hambatan"];

  for (const rawLine of lines) {
    const lower = rawLine.toLowerCase();

    const isBlocker = blockerTags.some((tag) => lower.startsWith(tag));
    const isToday = todayTags.some((tag) => lower.startsWith(tag));
    const isYesterday = yesterdayTags.some((tag) => lower.startsWith(tag));

    if (isBlocker) {
      blockers.push(stripTagPrefix(rawLine, blockerTags));
      continue;
    }

    if (isToday) {
      today.push(stripTagPrefix(rawLine, todayTags));
      continue;
    }

    if (isYesterday) {
      yesterday.push(stripTagPrefix(rawLine, yesterdayTags));
      continue;
    }

    if (yesterday.length <= today.length) {
      yesterday.push(rawLine);
    } else {
      today.push(rawLine);
    }
  }

  if (yesterday.length === 0 && lines.length > 0) {
    const cut = Math.max(1, Math.ceil(lines.length / 2));
    yesterday.push(...lines.slice(0, cut));
  }

  if (today.length === 0 && lines.length > 1) {
    const cut = Math.max(1, Math.ceil(lines.length / 2));
    today.push(...lines.slice(cut));
  }

  const yBlock = yesterday.map((line) => `- ${line}`).join("\n");
  const tBlock = today.map((line) => `- ${line}`).join("\n");
  const bBlock = blockers.map((line) => `- ${line}`).join("\n");

  return `What did I do yesterday:\n${yBlock}\n\nWhat will I do today:\n${tBlock}\n\nWhat is blocking me:\n${bBlock}`;
}

function buildJktDraft(source: string, yesterdayDate: string) {
  const lines = normalizeJournalLines(source);
  const activityBlock = lines.map((line) => `- ${line}`).join("\n");
  return `Waalaikumsalam,\n\nUpdate Activity *${yesterdayDate}*:\n\n${activityBlock}`;
}

function toneClass(tone: QuickActionTone) {
  if (tone === "mint") return "hover:border-[#a7f3d0] hover:text-[#a7f3d0]";
  if (tone === "violet") return "hover:border-[#d6bcfa] hover:text-[#d6bcfa]";
  return "hover:border-[#bfdbfe] hover:text-[#bfdbfe]";
}

function normalizeQuickActionUrl(rawUrl: string) {
  const candidate = rawUrl.trim();
  if (!candidate) return "";

  const withProtocol = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function createQuickActionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `link-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function App() {
  const [now, setNow] = useState(() => new Date());
  const [weather, setWeather] = useState<WeatherApiResponse | null>(null);
  const [weatherError, setWeatherError] = useState("");
  const [loadingWeather, setLoadingWeather] = useState(true);
  const [lastSync, setLastSync] = useState("");

  const [scratchpad, setScratchpad] = useLocalStorageState("thm-dashboard-scratchpad-v2", "");
  const [sgJournal, setSgJournal] = useLocalStorageState("thm-dashboard-sg-journal-v1", "");
  const [jktJournal, setJktJournal] = useLocalStorageState("thm-dashboard-jkt-journal-v1", "");
  const [quickActions, setQuickActions] = useLocalStorageState<QuickAction[]>(
    "thm-dashboard-quick-actions-v1",
    DEFAULT_QUICK_ACTIONS
  );
  const [quickLabel, setQuickLabel] = useState("");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickTone, setQuickTone] = useState<QuickActionTone>("blue");
  const [quickError, setQuickError] = useState("");

  const [sgDraft, setSgDraft] = useState("");
  const [jktDraft, setJktDraft] = useState("");
  const [generatedAt, setGeneratedAt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [assistMode, setAssistMode] = useState<"" | "llm" | "smart">("");
  const [copied, setCopied] = useState<"" | "sg" | "jkt">("");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    const fetchWeather = async () => {
      try {
        setLoadingWeather(true);
        setWeatherError("");
        const res = await fetch(
          "https://api.open-meteo.com/v1/forecast?latitude=-6.9667&longitude=110.4167&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,precipitation,weather_code&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=2&timezone=Asia%2FJakarta"
        );
        if (!res.ok) throw new Error("Weather request failed");
        const data = (await res.json()) as WeatherApiResponse;
        if (!active) return;
        setWeather(data);
        setLastSync(new Date().toISOString());
      } catch {
        if (!active) return;
        setWeatherError("Weather feed unavailable right now.");
      } finally {
        if (active) setLoadingWeather(false);
      }
    };

    fetchWeather();
    const refresh = window.setInterval(fetchWeather, 15 * 60 * 1000);

    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, []);

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Jakarta",
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    []
  );

  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
    []
  );

  const shortTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    []
  );

  const hourly = useMemo(() => {
    if (!weather) return [] as Array<{ time: string; temp: number; rain: number; code: number }>;

    const combined = weather.hourly.time.map((time, index) => ({
      time,
      temp: weather.hourly.temperature_2m[index],
      rain: weather.hourly.precipitation_probability[index],
      code: weather.hourly.weather_code[index],
      ts: parseJakartaHour(time),
    }));

    const nowTs = Date.now();
    const upcoming = combined.filter((entry) => entry.ts >= nowTs).slice(0, 12);
    const selected = upcoming.length ? upcoming : combined.slice(0, 12);

    return selected.map((item) => ({
      time: shortTimeFormatter.format(new Date(item.ts)),
      temp: item.temp,
      rain: item.rain,
      code: item.code,
    }));
  }, [shortTimeFormatter, weather]);

  const currentRain = hourly[0]?.rain ?? 0;

  const tempAnimated = useAnimatedNumber(weather?.current.temperature_2m ?? 0);
  const feelsAnimated = useAnimatedNumber(weather?.current.apparent_temperature ?? 0);
  const humidityAnimated = useAnimatedNumber(weather?.current.relative_humidity_2m ?? 0);
  const windAnimated = useAnimatedNumber(weather?.current.wind_speed_10m ?? 0);
  const rainAnimated = useAnimatedNumber(currentRain);

  const syncText = lastSync ? shortTimeFormatter.format(new Date(lastSync)) : "--:--";
  const weatherState = weather ? weatherLabel(weather.current.weather_code) : "Booting";

  const scratchWords = scratchpad.trim() ? scratchpad.trim().split(/\s+/).length : 0;
  const sgJournalLines = normalizeJournalLines(sgJournal).length;
  const jktJournalLines = normalizeJournalLines(jktJournal).length;

  const canGenerate = Boolean(sgJournal.trim() || jktJournal.trim());
  const yesterdayPreview = formatYesterdayDate(new Date());
  const generatedTimeText = generatedAt ? shortTimeFormatter.format(new Date(generatedAt)) : "--:--";

  const trackPointer = (event: React.MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    event.currentTarget.style.setProperty("--mx", `${x}%`);
    event.currentTarget.style.setProperty("--my", `${y}%`);
  };

  const generateReports = async () => {
    if (!canGenerate || isGenerating) return;

    setIsGenerating(true);

    const yesterdayDate = formatYesterdayDate(new Date());
    const fallbackSg = buildSgDraft(sgJournal);
    const fallbackJkt = buildJktDraft(jktJournal, yesterdayDate);

    setSgDraft(fallbackSg);
    setJktDraft(fallbackJkt);
    setAssistMode("smart");

    setGeneratedAt(new Date().toISOString());
    setIsGenerating(false);
  };

  const copyDraft = async (kind: "sg" | "jkt") => {
    const text = kind === "sg" ? sgDraft : jktDraft;
    if (!text.trim()) return;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(""), 1200);
    } catch {
      setCopied("");
    }
  };

  const addQuickAction = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const label = quickLabel.trim();
    const normalizedUrl = normalizeQuickActionUrl(quickUrl);

    if (!label) {
      setQuickError("Add a label before saving.");
      return;
    }
    if (!normalizedUrl) {
      setQuickError("Use a valid URL like example.com.");
      return;
    }
    if (quickActions.length >= 12) {
      setQuickError("Maximum 12 links reached. Remove one first.");
      return;
    }

    setQuickActions((prev) => [
      ...prev,
      {
        id: createQuickActionId(),
        label: label.slice(0, 28),
        url: normalizedUrl,
        tone: quickTone,
      },
    ]);

    setQuickLabel("");
    setQuickUrl("");
    setQuickTone("blue");
    setQuickError("");
  };

  const removeQuickAction = (id: string) => {
    setQuickActions((prev) => prev.filter((item) => item.id !== id));
    setQuickError("");
  };

  const resetQuickActions = () => {
    setQuickActions(DEFAULT_QUICK_ACTIONS);
    setQuickError("");
  };

  return (
    <main className="min-h-screen bg-[#0f1118] text-[#ecedf8]">
      <div className="dashboard-bg min-h-screen px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
        <div className="mx-auto max-w-[1320px] font-body">
          <section
            onMouseMove={trackPointer}
            className="reactive reveal-in mb-6 border border-[#e4e7f7] bg-[#141824]/95 px-5 py-6 sm:px-7 sm:py-7"
          >
            <div className="grid gap-8 lg:grid-cols-[1.45fr_1fr] lg:items-end">
              <div>
                <p className="font-data mb-3 flex items-center gap-2 text-[10px] tracking-[0.24em] text-[#c2c8df] sm:text-xs">
                  <span className="inline-block h-2 w-2 animate-pulse bg-[#a7f3d0]" />
                  LIVE // SEMARANG // WIB
                </p>
                <h1 className="font-display sweep text-[clamp(3rem,10vw,8.4rem)] uppercase leading-[0.88] text-[#f2f4ff]">
                  THM
                  <br />
                  <span className="font-accent text-[#d6bcfa] not-italic lowercase tracking-[-0.02em]">dashboard</span>
                </h1>
                <p className="mt-5 max-w-xl border-l border-[#a7f3d0] pl-4 text-sm text-[#ced3eb] sm:text-base">
                  Your personal operations layer: weather intelligence, launch links, notes, and work report drafting.
                </p>
              </div>

              <div className="grid gap-3 border border-[#e4e7f7] bg-[#10131c] p-4 sm:grid-cols-2">
                <div className="border border-[#31374b] bg-[#141924] p-3">
                  <p className="font-data text-[10px] text-[#9ea7c8]">DATE</p>
                  <p className="mt-2 text-sm text-[#eef2ff]">{dateFormatter.format(now)}</p>
                </div>
                <div className="border border-[#31374b] bg-[#141924] p-3">
                  <p className="font-data text-[10px] text-[#9ea7c8]">TIME</p>
                  <p className="mt-2 text-sm text-[#eef2ff]">{timeFormatter.format(now)}</p>
                </div>
                <div className="border border-[#31374b] bg-[#141924] p-3 sm:col-span-2">
                  <p className="font-data text-[10px] text-[#9ea7c8]">STATUS</p>
                  <p className="mt-2 text-sm text-[#eef2ff]">{weatherState} mode in Semarang</p>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
            <section className="space-y-6">
              <article
                onMouseMove={trackPointer}
                className="reactive reveal-in border border-[#e4e7f7] bg-[#141824]/95 p-5 sm:p-6"
              >
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <h2 className="font-display text-3xl uppercase leading-none tracking-[-0.05em] text-[#bfdbfe] sm:text-4xl">
                    Weather Feed
                  </h2>
                  <p className="font-data text-[11px] text-[#9ea7c8]">LAST SYNC {syncText} WIB</p>
                </div>

                {loadingWeather && <p className="font-data text-sm text-[#b9c3de]">Pulling weather stream...</p>}
                {weatherError && <p className="font-data text-sm text-[#ffb0c2]">{weatherError}</p>}

                {weather && !weatherError && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                      <div className="border border-[#2f3446] bg-[#10131c] p-3">
                        <p className="font-data text-[10px] text-[#98a2c4]">TEMP</p>
                        <p className="font-display mt-1 text-4xl tracking-[-0.04em] text-[#f0f2ff]">{tempAnimated.toFixed(1)}</p>
                        <p className="font-data text-[10px] text-[#98a2c4]">C</p>
                      </div>
                      <div className="border border-[#2f3446] bg-[#10131c] p-3">
                        <p className="font-data text-[10px] text-[#98a2c4]">FEELS</p>
                        <p className="font-display mt-1 text-4xl tracking-[-0.04em] text-[#f0f2ff]">{feelsAnimated.toFixed(1)}</p>
                        <p className="font-data text-[10px] text-[#98a2c4]">C</p>
                      </div>
                      <div className="border border-[#2f3446] bg-[#10131c] p-3">
                        <p className="font-data text-[10px] text-[#98a2c4]">HUMIDITY</p>
                        <p className="font-display mt-1 text-4xl tracking-[-0.04em] text-[#f0f2ff]">{Math.round(humidityAnimated)}</p>
                        <p className="font-data text-[10px] text-[#98a2c4]">%</p>
                      </div>
                      <div className="border border-[#2f3446] bg-[#10131c] p-3">
                        <p className="font-data text-[10px] text-[#98a2c4]">WIND</p>
                        <p className="font-display mt-1 text-4xl tracking-[-0.04em] text-[#f0f2ff]">{windAnimated.toFixed(1)}</p>
                        <p className="font-data text-[10px] text-[#98a2c4]">KM/H</p>
                      </div>
                      <div className="border border-[#2f3446] bg-[#10131c] p-3">
                        <p className="font-data text-[10px] text-[#98a2c4]">RAIN</p>
                        <p className="font-display mt-1 text-4xl tracking-[-0.04em] text-[#f0f2ff]">{Math.round(rainAnimated)}</p>
                        <p className="font-data text-[10px] text-[#98a2c4]">%</p>
                      </div>
                    </div>

                    <p className="mt-5 font-data text-[10px] tracking-[0.22em] text-[#9ea7c8]">NEXT 12 HOURS</p>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-12">
                      {hourly.map((hour) => (
                        <div key={hour.time} className="border border-[#30374a] bg-[#10131c] px-2 py-2 text-center">
                          <p className="font-data text-[10px] text-[#98a2c4]">{hour.time}</p>
                          <p className="font-display text-xl tracking-[-0.04em] text-[#d6bcfa]">{Math.round(hour.temp)}</p>
                          <p className="font-data text-[10px] text-[#98a2c4]">{Math.round(hour.rain)}%</p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </article>

              <article
                onMouseMove={trackPointer}
                className="reactive reveal-in border border-[#e4e7f7] bg-[#141824]/95 p-5 sm:p-6"
              >
                <div className="mb-4 flex items-end justify-between gap-3">
                  <h2 className="font-display text-3xl uppercase leading-none tracking-[-0.05em] text-[#a7f3d0] sm:text-4xl">
                    Quick Launch
                  </h2>
                  <p className="font-data text-[11px] text-[#9ea7c8]">{quickActions.length} LINKS</p>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {quickActions.map((item, index) => (
                    <div
                      key={item.id}
                      className={`action-card flex items-center gap-2 border border-[#3b4154] bg-[#10131c] px-3 py-2 text-sm text-[#ecedf8] ${toneClass(item.tone)}`}
                    >
                      <a href={item.url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="font-data text-[10px] text-[#97a1c3]">{String(index + 1).padStart(2, "0")}</span>
                        <span className="truncate">{item.label}</span>
                        <span className="ml-auto font-data text-[10px] text-[#97a1c3]">OPEN ↗</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => removeQuickAction(item.id)}
                        className="border border-[#3d455b] bg-[#0f131c] px-2 py-1 font-data text-[10px] text-[#c9d1ef] hover:border-[#ffb0c2] hover:text-[#ffb0c2]"
                      >
                        DEL
                      </button>
                    </div>
                  ))}
                </div>

                {quickActions.length === 0 && (
                  <p className="mt-3 font-data text-[10px] text-[#9ea7c8]">No links yet. Add your first one below.</p>
                )}

                <form onSubmit={addQuickAction} className="mt-3 border border-[#31384c] bg-[#10131c] p-3">
                  <p className="mb-2 font-data text-[10px] tracking-[0.2em] text-[#98a2c4]">ADD CUSTOM LINK</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      value={quickLabel}
                      onChange={(e) => setQuickLabel(e.target.value)}
                      placeholder="Label (e.g. Drive)"
                      className="w-full border border-[#3a4358] bg-[#0f131c] p-2 font-data text-xs text-[#ecedf8] outline-none placeholder:text-[#6f7899] focus:border-[#a7f3d0]"
                    />
                    <input
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                      placeholder="URL (e.g. drive.google.com)"
                      className="w-full border border-[#3a4358] bg-[#0f131c] p-2 font-data text-xs text-[#ecedf8] outline-none placeholder:text-[#6f7899] focus:border-[#bfdbfe]"
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      value={quickTone}
                      onChange={(e) => setQuickTone(e.target.value as QuickActionTone)}
                      className="border border-[#3a4358] bg-[#0f131c] px-2 py-1 font-data text-[10px] text-[#ecedf8] outline-none focus:border-[#d6bcfa]"
                    >
                      <option value="blue">Blue</option>
                      <option value="mint">Mint</option>
                      <option value="violet">Violet</option>
                    </select>
                    <button
                      type="submit"
                      className="border border-[#4f5a7a] bg-[#0f131c] px-3 py-1 font-data text-[10px] tracking-[0.08em] text-[#eef2ff] hover:-translate-y-[1px]"
                    >
                      ADD LINK
                    </button>
                    <button
                      type="button"
                      onClick={resetQuickActions}
                      className="border border-[#3d455b] bg-[#0f131c] px-3 py-1 font-data text-[10px] tracking-[0.08em] text-[#c9d1ef] hover:-translate-y-[1px]"
                    >
                      RESET DEFAULT
                    </button>
                    {quickError && <p className="font-data text-[10px] text-[#ffb0c2]">{quickError}</p>}
                  </div>
                </form>
              </article>
            </section>

            <section className="space-y-6">
              <article
                onMouseMove={trackPointer}
                className="reactive reveal-in border border-[#e4e7f7] bg-[#141824]/95 p-5 sm:p-6"
              >
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <h2 className="font-display text-3xl uppercase leading-none tracking-[-0.05em] text-[#d6bcfa] sm:text-4xl">
                    Work Reports
                  </h2>
                  <p className="font-data text-[11px] text-[#9ea7c8]">MANUAL GENERATE // TARGET 07:00</p>
                </div>

                <p className="mb-4 border-l border-[#bfdbfe] pl-3 text-sm text-[#ced3eb]">
                  Separate journals, one generate button. Output is ready for 09:00 reporting. Date is always yesterday ({yesterdayPreview}).
                </p>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="border border-[#31384c] bg-[#10131c] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-data text-[10px] tracking-[0.2em] text-[#98a2c4]">SG JOURNAL (EN)</p>
                      <p className="font-data text-[10px] text-[#98a2c4]">{sgJournalLines} LINES</p>
                    </div>
                    <textarea
                      value={sgJournal}
                      onChange={(e) => setSgJournal(e.target.value)}
                      placeholder="yesterday: fixed checkout bug&#10;today: deploy to staging&#10;blocker: waiting API key"
                      className="h-40 w-full resize-y border border-[#3a4358] bg-[#0f131c] p-2.5 font-data text-xs text-[#ecedf8] outline-none placeholder:text-[#6f7899] focus:border-[#bfdbfe]"
                    />
                  </div>

                  <div className="border border-[#31384c] bg-[#10131c] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-data text-[10px] tracking-[0.2em] text-[#98a2c4]">JKT JOURNAL (ID)</p>
                      <p className="font-data text-[10px] text-[#98a2c4]">{jktJournalLines} LINES</p>
                    </div>
                    <textarea
                      value={jktJournal}
                      onChange={(e) => setJktJournal(e.target.value)}
                      placeholder="- Menyelesaikan revisi landing page&#10;- Koordinasi dengan tim backend&#10;- Menyusun rencana deploy"
                      className="h-40 w-full resize-y border border-[#3a4358] bg-[#0f131c] p-2.5 font-data text-xs text-[#ecedf8] outline-none placeholder:text-[#6f7899] focus:border-[#a7f3d0]"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    onClick={generateReports}
                    disabled={!canGenerate || isGenerating}
                    className="border border-[#4f5a7a] bg-[#10131c] px-3 py-1.5 font-data text-xs tracking-[0.08em] text-[#eef2ff] transition-transform hover:-translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isGenerating ? "GENERATING..." : "GENERATE REPORTS"}
                  </button>
                  <span className="font-data text-[10px] text-[#9ea7c8]">
                    MODE: {assistMode === "llm" ? "LLM" : assistMode === "smart" ? "SMART" : "READY"}
                  </span>
                  <span className="font-data text-[10px] text-[#9ea7c8]">LAST RUN: {generatedTimeText} WIB</span>
                </div>

                <div className="mt-4 grid gap-3">
                  <div className="border border-[#30374a] bg-[#10131c] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-data text-[10px] tracking-[0.2em] text-[#bfdbfe]">SINGAPORE STANDUP</p>
                      <button
                        onClick={() => copyDraft("sg")}
                        className="border border-[#3d455b] bg-[#0f131c] px-2 py-1 font-data text-[10px] text-[#ecedf8] transition-transform hover:-translate-y-[1px]"
                      >
                        {copied === "sg" ? "COPIED" : "COPY"}
                      </button>
                    </div>
                    <pre className="min-h-[170px] whitespace-pre-wrap border border-[#2f3446] bg-[#0d1119] p-2.5 font-data text-xs text-[#d8ddf0]">
                      {sgDraft || "Generate to preview SG report draft."}
                    </pre>
                  </div>

                  <div className="border border-[#30374a] bg-[#10131c] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-data text-[10px] tracking-[0.2em] text-[#a7f3d0]">JAKARTA DAILY ACTIVITY</p>
                      <button
                        onClick={() => copyDraft("jkt")}
                        className="border border-[#3d455b] bg-[#0f131c] px-2 py-1 font-data text-[10px] text-[#ecedf8] transition-transform hover:-translate-y-[1px]"
                      >
                        {copied === "jkt" ? "COPIED" : "COPY"}
                      </button>
                    </div>
                    <pre className="min-h-[170px] whitespace-pre-wrap border border-[#2f3446] bg-[#0d1119] p-2.5 font-data text-xs text-[#d8ddf0]">
                      {jktDraft || "Generate to preview JKT report draft."}
                    </pre>
                  </div>
                </div>
              </article>

              <article
                onMouseMove={trackPointer}
                className="reactive reveal-in border border-[#e4e7f7] bg-[#141824]/95 p-5 sm:p-6"
              >
                <div className="mb-4 flex items-end justify-between gap-3">
                  <h2 className="font-display text-3xl uppercase leading-none tracking-[-0.05em] text-[#bfdbfe] sm:text-4xl">
                    Scratchpad
                  </h2>
                  <p className="font-data text-[11px] text-[#9ea7c8]">{scratchWords} WORDS</p>
                </div>

                <textarea
                  value={scratchpad}
                  onChange={(e) => setScratchpad(e.target.value)}
                  placeholder="Type raw ideas, temporary notes, links, anything..."
                  className="h-72 w-full resize-y border border-[#3a4358] bg-[#0f131c] p-3 font-data text-sm text-[#ecedf8] outline-none transition-colors placeholder:text-[#6f7899] focus:border-[#d6bcfa]"
                />
                <p className="mt-3 font-data text-[10px] tracking-[0.2em] text-[#9ea7c8]">LOCAL-ONLY STORAGE</p>
              </article>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

export default App;
