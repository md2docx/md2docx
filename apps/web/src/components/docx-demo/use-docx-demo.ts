import type { AstRef } from "@m2d/react-markdown/client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_PLUGINS_SAMPLE,
  PRESET_PLUGINS,
  PRESETS,
  TARGETS,
} from "./constants";
import { generateDocxBlob } from "./generator";
import {
  DEFAULT_DOCX_FOOTER_AST_JSON,
  DEFAULT_DOCX_FOOTER_MD,
  DEFAULT_DOCX_HEADER_AST_JSON,
  DEFAULT_DOCX_HEADER_MD,
} from "./header-footer";
import type {
  CodeEngine,
  DemoPluginOptions,
  ExecutionMode,
  HeaderFooterMode,
  ImageEngine,
  PluginId,
  PresetId,
  TargetId,
  TimingResult,
  ViewMode,
} from "./types";
import { downloadBlob, generateSnippet, getPresetDocxFilename } from "./utils";

/**
 * Manages full interactive state, preset loading, live preview, and DOCX generation for the demo playground.
 */
const AUTH_TOKEN_KEY = "md2docx_auth_token";

export interface GitHubAuthState {
  authenticated: boolean;
  login?: string;
  isSponsor: boolean;
}

const getApiBase = (): string =>
  (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

/** Resolves effective `@m2d/core` auto-layout config from demo options without overriding library defaults. */
const resolveDemoAutoLayout = (pluginOptions: DemoPluginOptions) => {
  const {
    preset,
    keepWithPrevious,
    mergeAdjacent,
    autoDropMargins,
    autoDropHeader,
    autoDropFooter,
  } = pluginOptions.autoLayout ?? {};
  const shared = {
    ...(keepWithPrevious !== undefined ? { keepWithPrevious } : {}),
    ...(mergeAdjacent !== undefined ? { mergeAdjacent } : {}),
    ...(autoDropMargins !== undefined ? { autoDropMargins } : {}),
    ...(autoDropHeader !== undefined ? { autoDropHeader } : {}),
    ...(autoDropFooter !== undefined ? { autoDropFooter } : {}),
  };
  if (preset === "off") return false as const;
  if (preset) {
    return {
      preset,
      ...shared,
    };
  }
  return Object.keys(shared).length > 0 ? shared : undefined;
};

export const useDocxDemo = () => {
  const [selectedPreset, setSelectedPreset] = useState<PresetId>("all");
  const [isPresetActive, setIsPresetActive] = useState(true);
  const [selectedTarget, setSelectedTarget] = useState<TargetId>("md2docx");
  const [markdown, setMarkdown] = useState(ALL_PLUGINS_SAMPLE);
  const [fullSampleText, setFullSampleText] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("edit");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("client");
  const [coverPage, setCoverPage] = useState(false);
  const [infoBox, setInfoBox] = useState(true);
  const [preferFrontmatter, setPreferFrontmatter] = useState(true);
  const [codeEngine, setCodeEngine] = useState<CodeEngine>("code");
  const [imageEngine, setImageEngine] = useState<ImageEngine>("worker");
  const [headerFooterMode, setHeaderFooterMode] =
    useState<HeaderFooterMode>("docx");
  const [headerMarkdown, setHeaderMarkdown] = useState(DEFAULT_DOCX_HEADER_MD);
  const [footerMarkdown, setFooterMarkdown] = useState(DEFAULT_DOCX_FOOTER_MD);
  const [headerAstJson, setHeaderAstJson] = useState(
    DEFAULT_DOCX_HEADER_AST_JSON,
  );
  const [footerAstJson, setFooterAstJson] = useState(
    DEFAULT_DOCX_FOOTER_AST_JSON,
  );
  const [enableIdbCache, setEnableIdbCache] = useState(true);
  const [pluginOptions, setPluginOptions] = useState<DemoPluginOptions>({});
  /** Resets all playground plugin options back to defaults. */
  const resetPluginOptions = () => setPluginOptions({});
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authState, setAuthState] = useState<GitHubAuthState>({
    authenticated: false,
    isSponsor: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    let token = window.localStorage.getItem(AUTH_TOKEN_KEY);

    if (hash.includes("auth_token=")) {
      const params = new URLSearchParams(hash.slice(1));
      const newToken = params.get("auth_token");
      if (newToken) {
        token = newToken;
        window.localStorage.setItem(AUTH_TOKEN_KEY, newToken);
      }
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    } else if (hash.includes("auth_error=")) {
      setErrorMsg("GitHub sign-in failed. Please try again.");
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }

    if (!token) return;
    setAuthToken(token);

    fetch(`${getApiBase()}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated) {
          setAuthState({
            authenticated: true,
            login: data.login,
            isSponsor: Boolean(data.isSponsor),
          });
        } else {
          window.localStorage.removeItem(AUTH_TOKEN_KEY);
          setAuthToken(null);
          setAuthState({ authenticated: false, isSponsor: false });
        }
      })
      .catch(() => {
        // Ignore transient network errors when checking cached session
      });
  }, []);

  const handleGitHubLogin = () => {
    if (typeof window === "undefined") return;
    const returnTo = encodeURIComponent(window.location.pathname);
    window.location.href = `${getApiBase()}/api/auth/github?returnTo=${returnTo}`;
  };

  const handleGitHubLogout = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
    setAuthToken(null);
    setAuthState({ authenticated: false, isSponsor: false });
  };

  /** Captured MDAST reference from @m2d/react-markdown preview */
  const previewAstRef = useRef<NonNullable<AstRef["current"]>>([]);

  const [enabledPlugins, setEnabledPlugins] = useState<
    Record<PluginId, boolean>
  >(PRESET_PLUGINS.all);

  const [clientLoading, setClientLoading] = useState(false);
  const [serverLoading, setServerLoading] = useState(false);
  const [timing, setTiming] = useState<TimingResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);

  const activePluginCount = useMemo(
    () => Object.values(enabledPlugins).filter(Boolean).length,
    [enabledPlugins],
  );

  const handleSelectPreset = (id: PresetId) => {
    setSelectedPreset(id);
    setIsPresetActive(true);
  };

  const handleMarkdownChange = (newMd: string) => {
    setMarkdown(newMd);
    setIsPresetActive(false);
  };

  const togglePlugin = (id: PluginId) => {
    setIsPresetActive(false);
    setEnabledPlugins((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllPlugins = (enable: boolean) => {
    setIsPresetActive(false);
    setEnabledPlugins({
      code: enable,
      frontmatter: enable,
      editorial: enable,
      a11y: enable,
      math: enable,
      mermaid: enable,
      chartjs: enable,
      image: enable,
      table: enable,
      list: enable,
      html: enable,
      emoji: enable,
    });
  };

  const toggleCoverPage = () => {
    setIsPresetActive(false);
    setCoverPage((v) => !v);
  };

  const toggleInfoBox = () => {
    setIsPresetActive(false);
    setInfoBox((v) => !v);
  };

  const togglePreferFrontmatter = () => {
    setIsPresetActive(false);
    setPreferFrontmatter((v) => !v);
  };

  const handleClearCache = () => {
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 2000);
  };

  const handleResetText = () => {
    setIsPresetActive(true);
    setEnabledPlugins(PRESET_PLUGINS[selectedPreset]);
    if (selectedPreset === "full" && fullSampleText) {
      setMarkdown(fullSampleText);
    } else {
      const match = PRESETS.find((p) => p.id === selectedPreset);
      if (match) setMarkdown(match.sample);
    }
  };

  // Sync active plugins and lazy-load full sample text when preset changes
  useEffect(() => {
    setEnabledPlugins(PRESET_PLUGINS[selectedPreset]);
    if (selectedPreset === "full") {
      if (!fullSampleText) {
        setLoadingSample(true);
        fetch("/api/sample")
          .then((res) => res.json())
          .then((data) => {
            if (data?.markdown) {
              setFullSampleText(data.markdown);
              setMarkdown(data.markdown);
            }
          })
          .catch((err) => console.error("Failed to load sample.md:", err))
          .finally(() => setLoadingSample(false));
      } else {
        setMarkdown(fullSampleText);
      }
    } else {
      const match = PRESETS.find((p) => p.id === selectedPreset);
      if (match) setMarkdown(match.sample);
    }
  }, [selectedPreset, fullSampleText]);

  // Live DOCX Blob for on-demand Word (.docx) preview (no eager pre-rendering)
  const previewConfigKey = useMemo(
    () =>
      JSON.stringify({
        markdown,
        selectedTarget,
        enabledPlugins,
        coverPage,
        infoBox,
        preferFrontmatter,
        codeEngine,
        imageEngine,
        selectedPreset,
        enableIdbCache,
        headerFooterMode,
        headerMarkdown,
        footerMarkdown,
        headerAstJson,
        footerAstJson,
        pluginOptions,
      }),
    [
      markdown,
      selectedTarget,
      enabledPlugins,
      coverPage,
      infoBox,
      preferFrontmatter,
      codeEngine,
      imageEngine,
      selectedPreset,
      enableIdbCache,
      headerFooterMode,
      headerMarkdown,
      footerMarkdown,
      headerAstJson,
      footerAstJson,
      pluginOptions,
    ],
  );
  const [liveBlobState, setLiveBlobState] = useState<{
    key: string;
    blob: Blob | null;
    error: string | null;
    renderTimeMs: number | null;
  } | null>(null);
  const [liveBlobLoading, setLiveBlobLoading] = useState(false);

  const isCurrentPreview = liveBlobState?.key === previewConfigKey;
  const liveBlob = isCurrentPreview ? liveBlobState.blob : null;
  const liveBlobError = isCurrentPreview ? liveBlobState.error : null;
  const liveBlobRenderTimeMs = isCurrentPreview
    ? liveBlobState.renderTimeMs
    : null;

  /** Generates the live DOCX preview Blob on demand when requested from the Word preview tab. */
  const handleGenerateDocxPreview = async () => {
    if (!markdown.trim()) {
      setLiveBlobState(null);
      return;
    }
    const targetKey = previewConfigKey;
    setLiveBlobLoading(true);
    const start = performance.now();
    try {
      const autoLayout = resolveDemoAutoLayout(pluginOptions);
      const blob = await generateDocxBlob({
        markdown,
        target: selectedTarget,
        enabledPlugins,
        coverPage,
        infoBox,
        preferFrontmatter,
        codeEngine,
        imageEngine,
        autoLayout,
        enableIdbCache,
        headerFooterMode,
        headerMarkdown,
        footerMarkdown,
        headerAstJson,
        footerAstJson,
        pluginOptions,
        title:
          selectedPreset === "full"
            ? "Markdown Syntax Showcase"
            : "md2docx Live Preview",
      });
      setLiveBlobState({
        key: targetKey,
        blob,
        error: null,
        renderTimeMs: Math.round(performance.now() - start),
      });
    } catch (err) {
      console.error("Live DOCX generation failed:", err);
      setLiveBlobState({
        key: targetKey,
        blob: null,
        error:
          err instanceof Error ? err.message : "Live DOCX generation error",
        renderTimeMs: null,
      });
    } finally {
      setLiveBlobLoading(false);
    }
  };

  /** Client-Side Generation using the selected Target */
  const handleClientGenerate = async () => {
    setClientLoading(true);
    setErrorMsg(null);
    const start = performance.now();
    try {
      const docxProps = {
        title:
          selectedPreset === "full"
            ? "Markdown Syntax Showcase"
            : "md2docx Feature Showcase",
        creator: `${selectedTarget} Browser Engine`,
      };

      const autoLayout = resolveDemoAutoLayout(pluginOptions);
      const docxBlob = await generateDocxBlob({
        markdown,
        target: selectedTarget,
        enabledPlugins,
        coverPage,
        infoBox,
        preferFrontmatter,
        codeEngine,
        imageEngine,
        autoLayout,
        enableIdbCache,
        headerFooterMode,
        headerMarkdown,
        footerMarkdown,
        headerAstJson,
        footerAstJson,
        pluginOptions,
        title: docxProps.title,
        creator: docxProps.creator,
      });

      const renderTimeMs = Math.round(performance.now() - start);
      const sizeKb = Number((docxBlob.size / 1024).toFixed(1));

      setLiveBlobState({
        key: previewConfigKey,
        blob: docxBlob,
        error: null,
        renderTimeMs,
      });
      setViewMode("docx");

      const targetLabel =
        TARGETS.find((t) => t.id === selectedTarget)?.name || "Client Engine";

      setTiming({
        mode: "client",
        targetName: targetLabel,
        renderTimeMs,
        networkTimeMs: 0,
        totalTimeMs: renderTimeMs,
        sizeKb,
      });
    } catch (err) {
      console.error("Client conversion failed:", err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Client-side DOCX conversion encountered an error.",
      );
    } finally {
      setClientLoading(false);
    }
  };

  /** Server-Side Generation via API endpoint with profiling */
  const handleServerGenerate = async () => {
    setServerLoading(true);
    setErrorMsg(null);
    const roundtripStart = performance.now();
    try {
      const apiBase = getApiBase();
      const response = await fetch(`${apiBase}/api/docx`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          markdown,
          target: selectedTarget,
          plugins: enabledPlugins,
          coverPage,
          infoBox,
          codeEngine,
          headerFooterMode,
          headerMarkdown,
          footerMarkdown,
          headerAstJson,
          footerAstJson,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || "Server conversion failed");
      }
      const blob = await response.blob();
      const totalTimeMs = Math.round(performance.now() - roundtripStart);

      const headerVal = response.headers.get("x-render-time");
      const serverRenderMs = headerVal
        ? Number.parseInt(headerVal, 10)
        : Math.round(totalTimeMs * 0.4);
      const networkTimeMs = Math.max(0, totalTimeMs - serverRenderMs);
      const sizeKb = Number((blob.size / 1024).toFixed(1));

      setLiveBlobState({
        key: previewConfigKey,
        blob,
        error: null,
        renderTimeMs: serverRenderMs,
      });
      setViewMode("docx");

      const targetLabel =
        TARGETS.find((t) => t.id === selectedTarget)?.name || "Server API";

      setTiming({
        mode: "server",
        targetName: `${targetLabel} (Server)`,
        renderTimeMs: serverRenderMs,
        networkTimeMs,
        totalTimeMs,
        sizeKb,
      });
    } catch (err) {
      console.error("Server conversion failed:", err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Server-side DOCX conversion encountered an error.",
      );
    } finally {
      setServerLoading(false);
    }
  };

  const generatedCode = useMemo(
    () =>
      generateSnippet(
        selectedTarget,
        enabledPlugins,
        executionMode,
        coverPage,
        infoBox,
        codeEngine,
      ),
    [
      selectedTarget,
      enabledPlugins,
      executionMode,
      coverPage,
      infoBox,
      codeEngine,
    ],
  );

  const handleCompileDocx = () => {
    if (executionMode === "client") {
      handleClientGenerate();
    } else {
      handleServerGenerate();
    }
  };

  const handleDownloadDocx = () => {
    if (!liveBlob) return;
    downloadBlob(
      liveBlob,
      getPresetDocxFilename(selectedPreset, selectedTarget, executionMode),
    );
  };

  return {
    selectedPreset,
    setSelectedPreset,
    isPresetActive,
    handleSelectPreset,
    selectedTarget,
    setSelectedTarget,
    markdown,
    setMarkdown: handleMarkdownChange,
    rawSetMarkdown: setMarkdown,
    loadingSample,
    viewMode,
    setViewMode,
    executionMode,
    setExecutionMode,
    coverPage,
    setCoverPage,
    infoBox,
    setInfoBox,
    preferFrontmatter,
    setPreferFrontmatter,
    togglePreferFrontmatter,
    headerFooterMode,
    setHeaderFooterMode,
    headerMarkdown,
    setHeaderMarkdown,
    footerMarkdown,
    setFooterMarkdown,
    headerAstJson,
    setHeaderAstJson,
    footerAstJson,
    setFooterAstJson,
    codeEngine,
    setCodeEngine,
    imageEngine,
    setImageEngine,
    enableIdbCache,
    setEnableIdbCache,
    pluginOptions,
    setPluginOptions,
    resetPluginOptions,
    toggleCoverPage,
    toggleInfoBox,
    enabledPlugins,
    togglePlugin,
    setAllPlugins,
    activePluginCount,
    clientLoading,
    serverLoading,
    timing,
    errorMsg,
    cacheCleared,
    handleClearCache,
    handleResetText,
    handleClientGenerate,
    handleServerGenerate,
    handleCompileDocx,
    handleDownloadDocx,
    generatedCode,
    previewAstRef,
    liveBlob,
    liveBlobLoading,
    liveBlobError,
    liveBlobRenderTimeMs,
    handleGenerateDocxPreview,
    authState,
    handleGitHubLogin,
    handleGitHubLogout,
  };
};
