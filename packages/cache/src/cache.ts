import xxhash from "xxhash-wasm";

/**
 * Centralized, persistent caching utility using IndexedDB and in-memory runtime cache.
 *
 * - Consolidates all cached data into a single IndexedDB database and store
 * - Prevents redundant computations by reusing results across sessions
 * - Enables plugin interoperability and optimizes resource usage
 */

/** IndexedDB database name used for plugin-wide persistent cache */
const CACHE_DB_NAME = "m2d-cache";

/** Schema version for IndexedDB */
const CACHE_DB_VERSION = 2;

/** Object store name used for storing expensive computation results */
const CACHE_STORE_NAME = "m2d";

/** Field name for tracking last access time (in minutes since epoch) */
const LAST_ACCESSED_FIELD = "last-accessed";

/** Throttle interval (in minutes) before refreshing `last-accessed` in IndexedDB on cache hits */
const LAST_ACCESSED_THROTTLE_MINUTES = 60;

/** In-memory cache to deduplicate ongoing parallel requests */
const defaultCache: Record<string, Promise<unknown>> = {};

/** Shared IndexedDB open promise reused across cache reads and writes */
let cachedDatabasePromise: Promise<IDBDatabase> | null = null;

/**
 * Purges all entries from the shared in-memory cache (or a custom cache map).
 */
export const clearInMemoryCache = (
  cache: Record<string, Promise<unknown>> = defaultCache,
): void => {
  for (const key of Object.keys(cache)) {
    delete cache[key];
  }
};

/* v8 ignore start - IndexedDB is not available in test environments */
/**
 * Opens (and creates if needed) the IndexedDB database and object store.
 * Reuses a single connection promise across reads and writes.
 */
const openCacheDatabase = (): Promise<IDBDatabase> => {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available"));
  }
  if (!cachedDatabasePromise) {
    cachedDatabasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);

      request.onupgradeneeded = (event) => {
        const database = request.result;
        if (!database.objectStoreNames.contains(CACHE_STORE_NAME)) {
          database.createObjectStore(CACHE_STORE_NAME, { keyPath: "id" });
        } else if (
          event.oldVersion > 0 &&
          event.oldVersion < CACHE_DB_VERSION
        ) {
          request.transaction?.objectStore(CACHE_STORE_NAME).clear();
        }
      };

      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          cachedDatabasePromise = null;
        };
        database.onclose = () => {
          cachedDatabasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        cachedDatabasePromise = null;
        reject(request.error);
      };
    });
  }
  return cachedDatabasePromise;
};

/**
 * Writes a value to IndexedDB under the given cache key.
 *
 * @param value - Object to store; must include `id` and `namespace`
 */
export const writeToCache = <T extends { namespace: string; id: string }>(
  value: T,
): Promise<void> => {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  return openCacheDatabase()
    .then((database) => {
      const transaction = database.transaction(CACHE_STORE_NAME, "readwrite");
      const store = transaction.objectStore(CACHE_STORE_NAME);
      store.put({ ...value, [LAST_ACCESSED_FIELD]: Date.now() / 60000 });

      return new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = (err) => reject(err);
      });
    })
    .catch((err) => {
      console.warn("[cache]", err);
    });
};

/**
 * Reads a cached value from IndexedDB by key.
 *
 * @param key - Unique cache key
 * @returns The cached value, or `undefined` if not found
 */
export const readFromCache = <T>(key: string): Promise<T | undefined> => {
  if (typeof indexedDB === "undefined") return Promise.resolve(undefined);
  return openCacheDatabase()
    .then((database) => {
      return new Promise<T | undefined>((resolve, reject) => {
        const transaction = database.transaction(CACHE_STORE_NAME, "readonly");
        const store = transaction.objectStore(CACHE_STORE_NAME);
        const request = store.get(key);

        request.onsuccess = () => {
          const result = request.result as
            | (T & {
                namespace: string;
                id: string;
                [LAST_ACCESSED_FIELD]?: number;
              })
            | undefined;
          if (result) {
            const nowMinutes = Date.now() / 60000;
            const lastAccessed = result[LAST_ACCESSED_FIELD] ?? 0;
            if (nowMinutes - lastAccessed >= LAST_ACCESSED_THROTTLE_MINUTES) {
              writeToCache(result);
            }
          }
          resolve(result);
        };

        request.onerror = () => reject(request.error);
      });
    })
    .catch((err) => {
      console.warn("[cache]", err);
      return undefined;
    });
};
/* v8 ignore end */

/** get list of serializable keys in sorted order */
const getSerializableKeys = (
  object: Record<string, unknown>,
  ignoreKeys: string[] = [],
) =>
  Object.keys(object).filter((key) => {
    const value = object[key];
    return (
      !ignoreKeys.includes(key) &&
      value !== undefined &&
      typeof value !== "function" &&
      typeof (value as PromiseLike<unknown>)?.then !== "function"
    );
  });

/**
 * Serializes a value into a stable string for cache key generation.
 *
 * - Recursively handles arrays and objects
 * - Skips functions, promises and undefined values
 * - Omits keys listed in `ignoreKeys` (only for objects)
 * - Ensures consistent key ordering for objects
 *
 * @param obj - The input to serialize (can be primitive, array, or object)
 * @param ignoreKeys - Keys to exclude from object serialization
 * @returns A stable, stringified representation
 */
export const stableSerialize = (
  obj: unknown,
  ignoreKeys: string[] = [],
): string => {
  if (Array.isArray(obj)) {
    return `[${obj
      .map((item) => stableSerialize(item, ignoreKeys))
      .join(",")}]`;
  }

  if (typeof obj !== "object" || obj === null) {
    return String(obj);
  }

  const copy: Record<string, unknown> = { ...obj };

  return getSerializableKeys(copy, ignoreKeys)
    .sort()
    .map((key) => `${key}:${stableSerialize(copy[key], ignoreKeys)}`)
    .join("|");
};

let xxhashPromise: Promise<Awaited<ReturnType<typeof xxhash>>> | null = null;
const getXxhash = () => {
  xxhashPromise ??= xxhash();
  return xxhashPromise;
};

/**
 * Generates a consistent 64-bit hash key for caching based on input arguments.
 *
 * - Serializes objects using `stableSerialize`
 * - Combines all arguments into a single stable string
 *
 * @param ignoreKeys - Keys to exclude from object serialization
 * @param args - Values to base the cache key on (objects, arrays, or primitives)
 * @returns A stable 64-bit hash string
 */
export const generateCacheKey = async (
  ignoreKeys: string[],
  namespace: string,
  ...args: unknown[]
): Promise<string> => {
  const { h64ToString } = await getXxhash();
  const serialized = `${namespace}:${args
    .map((arg) => stableSerialize(arg, ignoreKeys))
    .join(",")}`;
  return h64ToString(serialized);
};

/**
 * Configuration options for the persistent caching utility.
 *
 * @template TResult - Result type returned by the generator function.
 */
interface BaseCacheConfig<TResult> {
  /**
   * Keys to exclude when generating a stable cache key from input arguments.
   */
  ignoreKeys?: string[];

  /**
   * In-memory cache object, useful for cache sharing across plugins/tabs.
   */
  cache?: Record<string, Promise<TResult>>;

  /**
   * Predicate to determine whether a result is valid for caching.
   * If false, the result is returned to caller but NOT persisted to storage or memory.
   */
  shouldCache?: (result: TResult) => boolean;
}

interface MemoryOnlyCacheConfig<TResult> extends BaseCacheConfig<TResult> {
  /**
   * Store only in RAM (fast, temporary). No IndexedDB fallback.
   */
  cacheMode: "memory";

  /**
   * No parallel computation needed since memory cache is synchronous.
   */
  parallel?: never;
}

interface IdbOrBothCacheConfig<TResult> extends BaseCacheConfig<TResult> {
  /**
   * Store in IndexedDB, or both memory and IndexedDB.
   */
  cacheMode: "idb" | "both";

  /**
   * If true, read from cache and compute in parallel.
   * Defaults to false so IndexedDB hits skip redundant generator work.
   */
  parallel?: boolean;
}

/**
 * Type-safe configuration for createPersistentCache utility.
 */
export type CacheConfigType<TResult> =
  | MemoryOnlyCacheConfig<TResult>
  | IdbOrBothCacheConfig<TResult>;

/**
 * Creates a cached version of an async function with memory and/or persistent caching capabilities.
 *
 * ## Features:
 * - Prevents redundant computations across sessions or concurrent calls
 * - Shares results between tabs or plugins (Pass external cache object to share in-memory cache across plugins)
 * - Supports in-memory, IndexedDB, or both as cache targets
 * - Optional parallel execution of cache read and function compute
 * - Useful for data generation, API fetches, or any expensive computation
 *
 * ## Parameters
 * @template Args - Argument types of the generator function
 * @template Result - Return type of the generator function
 *
 * @param generator - The async function to cache (e.g., a fetcher or processor)
 * @param namespace - A tag used to group related cached entries for cleanup or metrics
 * @param config - Optional configuration:
 *   - `ignoreKeys` _(string[])_ — Keys to exclude from cache key generation (default: `[]`)
 *   - `cache` _(Record<string, Promise<Result>>)_ — External in-memory cache object to sync across plugins/tabs (default: internal default cache)
 *   - `cacheMode` _(`"memory"` | `"idb"` | `"both"`)_ — Where to store the result:
 *       - `"memory"`: RAM-only; fast but temporary
 *       - `"idb"`: stores in IndexedDB only; avoids memory usage; Useful for processing large data
 *       - `"both"` (default): caches in both RAM and IndexedDB
 *   - `parallel` _(boolean)_ — If true, reads from cache and computes in parallel (default: `true`);
 *       ignored when `cacheMode` is `"memory"`
 *
 * @returns A memoized async function that handles caching automatically.
 *
 * @example
 * const fetchWithCache = createPersistentCache(fetchJson, "remote-data");
 * await fetchWithCache("https://example.com/api/data");
 */
export const createPersistentCache = <TArgs extends unknown[], TResult>(
  generator: (...args: TArgs) => Promise<TResult>,
  namespace: string,
  config?: CacheConfigType<TResult>,
): ((...args: TArgs) => Promise<TResult>) => {
  const {
    ignoreKeys = [],
    cache = defaultCache as Record<string, Promise<TResult>>,
    cacheMode = "both",
    parallel = false,
    shouldCache,
  } = config ?? {};

  return async (...args: TArgs): Promise<TResult> => {
    const cacheKey = await generateCacheKey(ignoreKeys, namespace, ...args);

    if (cacheMode === "memory") {
      if (!cache[cacheKey]) {
        const promise = generator(...args);
        cache[cacheKey] = promise;
        promise
          .then((res) => {
            if (shouldCache && !shouldCache(res)) {
              Reflect.deleteProperty(cache, cacheKey);
            }
          })
          .catch(() => {
            Reflect.deleteProperty(cache, cacheKey);
          });
      }
      return cache[cacheKey];
    }

    if (cacheMode === "both" && Object.hasOwn(cache, cacheKey)) {
      return cache[cacheKey];
    }

    const resultPromise = (async () => {
      let fromCache = false;
      let result: TResult;

      if (parallel) {
        const genPromise = generator(...args).then((value) => ({
          value,
          fromCache: false,
        }));
        // Prevent unhandled rejection if cache hits before generator rejects
        genPromise.catch(() => {});
        const cachePromise = readFromCache<TResult>(cacheKey).then((cached) =>
          cached !== undefined
            ? { value: cached, fromCache: true }
            : genPromise,
        );
        const resolved = await Promise.race([cachePromise, genPromise]);
        result = resolved.value;
        fromCache = resolved.fromCache;
      } else {
        const cached = await readFromCache<TResult>(cacheKey);
        if (cached !== undefined) {
          result = cached;
          fromCache = true;
        } else {
          result = await generator(...args);
        }
      }

      if (!shouldCache || shouldCache(result)) {
        if (!fromCache) {
          const resultsToCache = { id: cacheKey, namespace } as {
            id: string;
            namespace: string;
            [key: string]: unknown;
          };
          if (result) {
            getSerializableKeys(result).forEach((key) => {
              resultsToCache[key] = (result as Record<string, unknown>)[key];
            });
          }
          writeToCache(resultsToCache);
        }
      } else if (cacheMode === "both") {
        Reflect.deleteProperty(cache, cacheKey);
      }
      return result;
    })();

    if (cacheMode === "both") {
      cache[cacheKey] = resultPromise;
      resultPromise.catch(() => {
        Reflect.deleteProperty(cache, cacheKey);
      });
    }

    return resultPromise;
  };
};

/**
 * Deletes stale cache entries from IndexedDB based on age and namespace.
 *
 * - Only entries with matching `namespace` are considered
 * - Entries older than `maxAgeMinutes` (based on `last-accessed` field) are deleted
 *
 * Requirements for each entry:
 * - `namespace: string` set in `createPersistentCache`
 * - `last-accessed: number` is automatically set by `writeToCache`
 *
 * @param maxAgeMinutes - Age threshold in minutes; entries older than this will be removed
 * @param namespace - Namespace tag to limit cleanup scope
 */
export const simpleCleanup = async (
  maxAgeMinutes: number,
  namespace: string,
): Promise<void> => {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openCacheDatabase();
    const tx = db.transaction(CACHE_STORE_NAME, "readwrite");
    const store = tx.objectStore(CACHE_STORE_NAME);
    const now = Date.now() / 60000; // current time in minutes

    const request = store.openCursor();

    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;

      const value = cursor.value;
      const lastAccessed = value[LAST_ACCESSED_FIELD] ?? 0;

      if (value.namespace === namespace && now - lastAccessed > maxAgeMinutes) {
        cursor.delete();
      }

      cursor.continue();
    };
  } catch (err) {
    console.warn("[cache cleanup]", err);
  }
};
