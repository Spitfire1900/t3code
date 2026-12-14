import { ProjectId, type EnvironmentId } from "@t3tools/contracts";
import {
  isExplicitRelativePath,
  isUncPath,
  isWindowsAbsolutePath,
  isWindowsDrivePath,
  normalizeProjectPathForComparison,
  normalizeProjectPathForDispatch,
} from "@t3tools/shared/path";

import type { EnvironmentProject } from "./models.ts";

export { normalizeProjectPathForComparison };

export const SCRATCH_PROJECT_TITLE = "No project";

/**
 * Names an environment's No project home before any client has opened it, so a task can start
 * there offline. The server creates the home and picks its id only when such a task sends.
 */
export const UNOPENED_SCRATCH_PROJECT_ID = ProjectId.make("t3:unopened-no-project");

export const isWindowsPlatform = (platform: string): boolean => {
  return /^win(dows)?/i.test(platform);
};

export const collapsePosixRoot = (value: string, platform: string): string =>
  isWindowsPlatform(platform) ? value : value.replace(/^\/{2,}/, "/");

function getAbsolutePathKind(value: string): "unix" | "windows" | null {
  if (isWindowsDrivePath(value) || isUncPath(value)) {
    return "windows";
  }
  if (value.startsWith("/")) {
    return "unix";
  }
  return null;
}

export function preferredPathSeparator(value: string): "/" | "\\" {
  const absolutePathKind = getAbsolutePathKind(value);
  if (absolutePathKind === "windows") return "\\";
  if (absolutePathKind === "unix") return "/";
  return value.includes("\\") ? "\\" : "/";
}

export function hasTrailingPathSeparator(value: string): boolean {
  return (getAbsolutePathKind(value) === "unix" ? /\/$/ : /[\\/]$/).test(value);
}

export { isExplicitRelativePath as isExplicitRelativeProjectPath };

function splitPathSegments(value: string, separator: "/" | "\\"): string[] {
  return value.split(separator === "/" ? /\/+/ : /[\\/]+/).filter(Boolean);
}

function getLastPathSeparatorIndex(value: string): number {
  if (getAbsolutePathKind(value) === "unix") {
    return value.lastIndexOf("/");
  }
  return Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\"));
}

function splitAbsolutePath(value: string): {
  root: string;
  separator: "/" | "\\";
  segments: string[];
} | null {
  if (isWindowsDrivePath(value)) {
    const root = `${value.slice(0, 2)}\\`;
    const segments = splitPathSegments(value.slice(root.length), "\\");
    return { root, separator: "\\", segments };
  }
  if (isUncPath(value) || /^\/\/(?!\/)/.test(value)) {
    const separator = isUncPath(value) ? "\\" : "/";
    const [server, share, ...segments] = splitPathSegments(value, separator);
    if (!server || !share) return null;
    return {
      root: `${separator}${separator}${server}${separator}${share}${separator}`,
      separator,
      segments,
    };
  }
  if (value.startsWith("/")) {
    return {
      root: "/",
      separator: "/",
      segments: splitPathSegments(value.slice(1), "/"),
    };
  }
  return null;
}

export function isFilesystemBrowseQuery(value: string, platform = ""): boolean {
  const allowWindowsPaths = isWindowsPlatform(platform);
  return (
    value.startsWith("./") ||
    value.startsWith("../") ||
    value.startsWith(".\\") ||
    value.startsWith("..\\") ||
    value.startsWith("/") ||
    value.startsWith("~/") ||
    (allowWindowsPaths && isWindowsAbsolutePath(value))
  );
}

export function isUnsupportedWindowsProjectPath(value: string, platform: string): boolean {
  return isWindowsAbsolutePath(value) && !isWindowsPlatform(platform);
}

export function resolveProjectPathForDispatch(
  value: string,
  cwd: string | null | undefined,
  platform: string,
): string {
  const trimmedValue = collapsePosixRoot(value.trim(), platform);
  const relativeTo = isExplicitRelativePath(trimmedValue) ? cwd : null;
  // The destination server expands `~/`, so it is a root of its own, and `..` cannot leave it here.
  const base =
    !relativeTo && trimmedValue.startsWith("~/")
      ? {
          root: "~/",
          separator: "/" as const,
          segments: splitPathSegments(trimmedValue.slice(2), "/"),
        }
      : splitAbsolutePath(normalizeProjectPathForDispatch(relativeTo || trimmedValue));
  if (!base) {
    return normalizeProjectPathForDispatch(trimmedValue);
  }
  const segments = relativeTo
    ? [...base.segments, ...splitPathSegments(trimmedValue, base.separator)]
    : base.segments;
  if (!relativeTo && !segments.some((segment) => segment === "." || segment === "..")) {
    return normalizeProjectPathForDispatch(trimmedValue);
  }

  const nextSegments: string[] = [];
  for (const segment of segments) {
    if (segment === ".") continue;
    if (segment === "..") {
      // `~/..` is the home folder's parent, which the server resolves; keep it.
      const last = nextSegments.at(-1);
      if (base.root === "~/" && (last === undefined || last === "..")) nextSegments.push(segment);
      else nextSegments.pop();
      continue;
    }
    nextSegments.push(segment);
  }

  return normalizeProjectPathForDispatch(`${base.root}${nextSegments.join(base.separator)}`);
}

/**
 * A folder picked in a native dialog is a physical path, so trimming it can name its sibling.
 * Project roots are stored trimmed, so POSIX paths ending in whitespace cannot be added as picked.
 * Windows file names cannot end in whitespace, so a picked Windows path keeps its usual handling.
 */
export function isUnrepresentablePickedProjectPath(value: string, platform: string): boolean {
  if (isWindowsPlatform(platform)) return false;
  // Some pickers append a separator: `/srv/demo /` still ends at a folder named `demo `.
  const path = value.replace(/\/+$/, "");
  return path !== path.trim();
}

export function findProjectByPath<T extends { workspaceRoot?: string; cwd?: string }>(
  projects: ReadonlyArray<T>,
  candidatePath: string,
): T | undefined {
  const normalizedCandidate = normalizeProjectPathForComparison(candidatePath);
  if (normalizedCandidate.length === 0) {
    return undefined;
  }
  return projects.find((project) => {
    const cwd = project.workspaceRoot ?? project.cwd;
    return cwd ? normalizeProjectPathForComparison(cwd) === normalizedCandidate : false;
  });
}

export function isScratchProject(
  project: { readonly workspaceRoot: string; readonly isScratch?: true },
  scratchWorkspaceRoot: string | null | undefined,
): boolean {
  return (
    project.isScratch === true ||
    (scratchWorkspaceRoot != null &&
      findProjectByPath([project], scratchWorkspaceRoot) !== undefined)
  );
}

/** The environment's No project home as the client last saw it, so a task can start offline. */
export function findScratchProject<
  P extends {
    readonly environmentId: string;
    readonly workspaceRoot: string;
    readonly isScratch?: true;
    readonly archivedAt?: string | null | undefined;
  },
>(
  projects: ReadonlyArray<P>,
  environmentId: string,
  scratchWorkspaceRoot: string | null | undefined,
): P | undefined {
  return projects.find(
    (project) =>
      project.environmentId === environmentId &&
      project.archivedAt == null &&
      isScratchProject(project, scratchWorkspaceRoot),
  );
}

/** Stands in for an environment's No project home until a client opens it. */
export function unopenedScratchProject(
  environmentId: EnvironmentId,
  scratchWorkspaceRoot: string,
): EnvironmentProject {
  return {
    environmentId,
    id: UNOPENED_SCRATCH_PROJECT_ID,
    title: SCRATCH_PROJECT_TITLE,
    workspaceRoot: scratchWorkspaceRoot,
    defaultModelSelection: null,
    projectIcon: { kind: "lucide", name: "message-square-dashed", color: "gray" },
    scripts: [],
    createdAt: "1970-01-01T00:00:00.000Z",
    updatedAt: "1970-01-01T00:00:00.000Z",
    isScratch: true,
  };
}

/**
 * The projects plus each environment's No project home under `UNOPENED_SCRATCH_PROJECT_ID`: a
 * stand-in until the client sees the opened one. Drafts and queued tasks naming it resolve.
 */
export function withScratchStandIns(
  projects: ReadonlyArray<EnvironmentProject>,
  serverConfigs: ReadonlyMap<
    EnvironmentId,
    { readonly scratchWorkspaceRoot?: string | null | undefined } | null | undefined
  >,
  previous?: ReadonlyArray<EnvironmentProject>,
): ReadonlyArray<EnvironmentProject> {
  const previousStandIns = new Map(
    (previous ?? [])
      .filter((project) => project.id === UNOPENED_SCRATCH_PROJECT_ID)
      .map((project) => [project.environmentId, project] as const),
  );
  const standIns: EnvironmentProject[] = [];
  for (const [environmentId, config] of serverConfigs) {
    const workspaceRoot = config?.scratchWorkspaceRoot;
    if (workspaceRoot == null) continue;
    const opened = findScratchProject(projects, environmentId, workspaceRoot);
    const next = opened
      ? { ...opened, id: UNOPENED_SCRATCH_PROJECT_ID }
      : unopenedScratchProject(environmentId, workspaceRoot);
    const kept = previousStandIns.get(environmentId);
    standIns.push(kept && sameStandIn(kept, next) ? kept : next);
  }
  const result = standIns.length === 0 ? projects : [...projects, ...standIns];
  return previous !== undefined &&
    previous.length === result.length &&
    previous.every((project, index) => project === result[index])
    ? previous
    : result;
}

// An opened home's edits bump its updatedAt; an unopened one changes only with its root.
function sameStandIn(left: EnvironmentProject, right: EnvironmentProject): boolean {
  return (
    left.workspaceRoot === right.workspaceRoot &&
    left.updatedAt === right.updatedAt &&
    left.title === right.title &&
    left.archivedAt === right.archivedAt
  );
}

export function inferProjectTitleFromPath(value: string): string {
  const normalized = normalizeProjectPathForDispatch(value);
  const absolutePath = splitAbsolutePath(normalized);
  if (absolutePath) {
    // A `//server/share` or `\\server\share` root has no segments of its own but is still named after its share.
    const rootName =
      absolutePath.separator === "/" || isUncPath(normalized)
        ? splitPathSegments(absolutePath.root, absolutePath.separator).findLast(Boolean)
        : undefined;
    return absolutePath.segments.findLast(Boolean) ?? rootName ?? normalized;
  }
  const segments = normalized.split(/[/\\]/);
  return segments.findLast(Boolean) ?? normalized;
}

export function appendBrowsePathSegment(currentPath: string, segment: string): string {
  const separator = preferredPathSeparator(currentPath);
  return `${getBrowseDirectoryPath(currentPath)}${segment}${separator}`;
}

export function getBrowseLeafPathSegment(currentPath: string): string {
  const lastSeparatorIndex = getLastPathSeparatorIndex(currentPath);
  return currentPath.slice(lastSeparatorIndex + 1);
}

export function getBrowseDirectoryPath(currentPath: string): string {
  if (hasTrailingPathSeparator(currentPath)) {
    return currentPath;
  }
  const lastSeparatorIndex = getLastPathSeparatorIndex(currentPath);
  return lastSeparatorIndex < 0 ? currentPath : currentPath.slice(0, lastSeparatorIndex + 1);
}

export function ensureBrowseDirectoryPath(currentPath: string): string {
  const trimmed = currentPath.trim();
  if (trimmed.length === 0 || hasTrailingPathSeparator(trimmed)) {
    return trimmed;
  }
  return `${trimmed}${preferredPathSeparator(trimmed)}`;
}

export function getBrowseParentPath(currentPath: string): string | null {
  const trimmed = normalizeProjectPathForDispatch(currentPath);
  const absolutePath = splitAbsolutePath(trimmed);
  if (absolutePath) {
    if (absolutePath.segments.length === 0) return null;
    if (absolutePath.segments.length === 1) return absolutePath.root;
    const parentSegments = absolutePath.segments.slice(0, -1).join(absolutePath.separator);
    return `${absolutePath.root}${parentSegments}${absolutePath.separator}`;
  }

  const separator = preferredPathSeparator(currentPath);
  const lastSeparatorIndex = getLastPathSeparatorIndex(trimmed);
  if (lastSeparatorIndex < 0) return null;
  if (lastSeparatorIndex === 2 && /^[a-zA-Z]:/.test(trimmed)) {
    return `${trimmed.slice(0, 2)}${separator}`;
  }
  return trimmed.slice(0, lastSeparatorIndex + 1);
}

export function canNavigateUp(currentPath: string): boolean {
  return hasTrailingPathSeparator(currentPath) && getBrowseParentPath(currentPath) !== null;
}

export * from "./projectCommands.ts";
export * from "./projectEntities.ts";
export * from "./projectRemoval.ts";
export * from "./projectTrackedFolders.ts";
