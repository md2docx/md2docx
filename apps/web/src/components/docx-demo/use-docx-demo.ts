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
import { DEFAULT_DEMO_PLUGIN_OPTIONS } from "./plugin-options-panel";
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
  const [pluginOptions, setPluginOptions] = useState<DemoPluginOptions>(
    DEFAULT_DEMO_PLUGIN_OPTIONS,
  );
  const resetPluginOptions = () =>
    setPluginOptions(DEFAULT_DEMO_PLUGIN_OPTIONS);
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
  const [cacheVersion, setCacheVersion] = useState(0);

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

  const handleClearCache = () => {
    setCacheCleared(true);
    setCacheVersion((v) => v + 1);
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

  // Live DOCX Blob for instant side-by-side preview
  const [liveBlob, setLiveBlob] = useState<Blob | null>(null);
  const [liveBlobLoading, setLiveBlobLoading] = useState(false);
  const [liveBlobError, setLiveBlobError] = useState<string | null>(null);
  const [liveBlobRenderTimeMs, setLiveBlobRenderTimeMs] = useState<
    number | null
  >(null);

  // Debounced auto-generation of liveBlob on changes
  useEffect(() => {
    void cacheVersion;
    let isMounted = true;
    const timer = setTimeout(async () => {
      if (!markdown.trim()) {
        setLiveBlob(null);
        return;
      }
      setLiveBlobLoading(true);
      setLiveBlobError(null);
      const start = performance.now();
      try {
        const autoLayout =
          pluginOptions.autoLayout.preset === "off"
            ? false
            : pluginOptions.autoLayout.preset !== "auto"
              ? {
                  preset: pluginOptions.autoLayout.preset,
                  keepWithPrevious: pluginOptions.autoLayout.keepWithPrevious,
                  mergeAdjacent: pluginOptions.autoLayout.mergeAdjacent,
                }
              : selectedPreset === "auto-layout" || selectedPreset === "full"
                ? {
                    preset: "fit" as const,
                    keepWithPrevious: pluginOptions.autoLayout.keepWithPrevious,
                    mergeAdjacent: pluginOptions.autoLayout.mergeAdjacent,
                  }
                : undefined;
        const blob = await generateDocxBlob({
          markdown,
          target: selectedTarget,
          enabledPlugins,
          coverPage,
          infoBox,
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
        if (isMounted) {
          setLiveBlob(blob);
          setLiveBlobRenderTimeMs(Math.round(performance.now() - start));
        }
      } catch (err) {
        if (isMounted) {
          console.error("Live DOCX generation failed:", err);
          setLiveBlobError(
            err instanceof Error ? err.message : "Live DOCX generation error",
          );
        }
      } finally {
        if (isMounted) {
          setLiveBlobLoading(false);
        }
      }
    }, 350);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [
    markdown,
    selectedTarget,
    enabledPlugins,
    coverPage,
    infoBox,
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
    cacheVersion,
  ]);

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

      const autoLayout =
        pluginOptions.autoLayout.preset === "off"
          ? false
          : pluginOptions.autoLayout.preset !== "auto"
            ? {
                preset: pluginOptions.autoLayout.preset,
                keepWithPrevious: pluginOptions.autoLayout.keepWithPrevious,
                mergeAdjacent: pluginOptions.autoLayout.mergeAdjacent,
              }
            : selectedPreset === "auto-layout" || selectedPreset === "full"
              ? {
                  preset: "fit" as const,
                  keepWithPrevious: pluginOptions.autoLayout.keepWithPrevious,
                  mergeAdjacent: pluginOptions.autoLayout.mergeAdjacent,
                }
              : undefined;
      const docxBlob = await generateDocxBlob({
        markdown,
        target: selectedTarget,
        enabledPlugins,
        coverPage,
        infoBox,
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

      downloadBlob(
        docxBlob,
        getPresetDocxFilename(selectedPreset, selectedTarget, "client"),
      );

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

      downloadBlob(
        blob,
        getPresetDocxFilename(selectedPreset, selectedTarget, "server"),
      );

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

  const handleExportDocx = () => {
    if (executionMode === "client") {
      handleClientGenerate();
    } else {
      handleServerGenerate();
    }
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
    handleExportDocx,
    generatedCode,
    previewAstRef,
    liveBlob,
    liveBlobLoading,
    liveBlobError,
    liveBlobRenderTimeMs,
    authState,
    handleGitHubLogin,
    handleGitHubLogout,
  };
};
