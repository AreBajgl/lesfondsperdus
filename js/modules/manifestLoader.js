/**
 * Module centralisé de chargement des manifests IIIF
 * Gère la déduplication, le cache intelligent, les retries robustes
 */

import { fetchManifestData } from './api.js';
import * as Cache from './cache.js';

// Configuration
const CONFIG = {
    CACHE_TTL_MS: 5 * 60 * 1000, // 5 min cache local (plus court que serveur)
    SHORT_TIMEOUT_MS: 5000, // Modal = 5s
    LONG_TIMEOUT_MS: 10000, // Manuel reload = 10s
    RETRY_DELAYS_MS: [200, 500, 1000], // Exponential: 200ms, 500ms, 1s
    RATE_LIMIT_MIN_DELAY_MS: 2 * 60 * 1000, // 429: cooldown global strict minimal de 2 min
    RATE_LIMIT_MAX_DELAY_MS: 5 * 60 * 1000, // plafond de 5 min
};

// État global du loader
let _inflightRequests = new Map(); // arkId -> Promise<manifest>
let _failureTimestamps = new Map(); // arkId -> [timestamps...]
let _progressCallbacks = new Map(); // arkId -> callback
let _globalRateLimitUntil = 0; // Timestamp until which we should wait
let _globalMinIntervalMs = 400; // Minimum gap between requests
let _lastRequestAt = 0;

/**
 * Crée un timeout promise which rejects after ms
 */
function makeTimeoutPromise(timeoutMs) {
    return new Promise((_, reject) => {
        setTimeout(() => reject(new Error(`Manifest fetch timeout after ${timeoutMs}ms`)), timeoutMs);
    });
}

/**
 * Estime le délai avant la prochaine tentative basé sur l'historique d'erreurs
 * Retourne 0 si on peut essayer immédiatement
 */
function getBackoffDelay(arkId) {
    const timestamps = _failureTimestamps.get(arkId) || [];
    
    // Garder seulement les erreurs des 2 dernières minutes
    const now = Date.now();
    const recentFailures = timestamps.filter(t => now - t < 2 * 60 * 1000);
    _failureTimestamps.set(arkId, recentFailures);
    
    // Backoff: après N erreurs récentes, attendre N * 1000ms
    const failureCount = recentFailures.length;
    if (failureCount === 0) return 0;
    if (failureCount <= 3) return failureCount * 500; // 500ms, 1s, 1.5s
    return 3000; // Max 3s
}

/**
 * Enregistre une erreur et retourne le délai avant la prochaine tentative
 */
function recordFailure(arkId) {
    const timestamps = _failureTimestamps.get(arkId) || [];
    timestamps.push(Date.now());
    _failureTimestamps.set(arkId, timestamps);
    return getBackoffDelay(arkId);
}

function setGlobalRateLimit(delayMs) {
    const clampedDelay = Math.min(
        CONFIG.RATE_LIMIT_MAX_DELAY_MS,
        Math.max(CONFIG.RATE_LIMIT_MIN_DELAY_MS, delayMs || 0)
    );
    const until = Date.now() + clampedDelay;
    _globalRateLimitUntil = Math.max(_globalRateLimitUntil, until);
    _globalMinIntervalMs = Math.max(_globalMinIntervalMs, 2000);
}

async function waitForGlobalSlot() {
    const now = Date.now();
    const waitForRateLimit = Math.max(0, _globalRateLimitUntil - now);
    const sinceLast = now - _lastRequestAt;
    const waitForInterval = Math.max(0, _globalMinIntervalMs - sinceLast);
    const waitMs = Math.max(waitForRateLimit, waitForInterval);

    if (waitMs > 0) {
        await new Promise(resolve => setTimeout(resolve, waitMs));
    }

    _lastRequestAt = Date.now();
}

/**
 * Notify progress (pour montrer "Chargement..." en temps réel)
 */
function notifyProgress(arkId, status) {
    const callback = _progressCallbacks.get(arkId);
    if (callback) {
        try {
            callback(status);
        } catch (e) {
            console.warn('[ManifestLoader] Progress callback error:', e);
        }
    }
}

/**
 * Core function: load manifest with intelligent retries and deduplication
 * @param {string} arkId
 * @param {Object} options
 *   - timeout: timeout in ms (default: SHORT_TIMEOUT_MS)
 *   - maxRetries: max retry attempts (default: 2)
 *   - forceRefresh: bypass cache (default: false)
 *   - onProgress: callback(status) for UI updates
 * @returns {Promise<Object>} full manifest data
 */
export async function loadManifest(arkId, options = {}) {
    const {
        timeout = CONFIG.SHORT_TIMEOUT_MS,
        maxRetries = 2,
        forceRefresh = false,
        enrichMetadata = true,
        onProgress = null
    } = options;

    if (!arkId) throw new Error('Missing arkId');

    // Register progress callback if provided
    if (onProgress) {
        _progressCallbacks.set(arkId, onProgress);
    }

    // Check if already loading (deduplication)
    if (!forceRefresh && _inflightRequests.has(arkId)) {
        console.log(`[ManifestLoader] Reusing in-flight request for ${arkId}`);
        return _inflightRequests.get(arkId);
    }

    // Check local cache first
    if (!forceRefresh) {
        try {
            const cached = Cache.get(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId);
            if (cached) {
                console.log(`[ManifestLoader] Cache hit for ${arkId}`);
                notifyProgress(arkId, 'cached');
                return cached;
            }
        } catch (e) {
            console.debug('[ManifestLoader] Cache read error:', e);
        }
    }

    // Create the loading promise
    const promise = (async () => {
        const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
        let lastError = null;

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                // Check backoff delay before retry (not before first attempt)
                if (attempt > 0) {
                    const delay = getBackoffDelay(arkId);
                    if (delay > 0) {
                        console.log(`[ManifestLoader] Backoff ${arkId}: waiting ${delay}ms before retry ${attempt}`);
                        await sleep(delay);
                    }
                }

                await waitForGlobalSlot();

                notifyProgress(arkId, `loading:attempt:${attempt + 1}`);
                console.log(`[ManifestLoader] Loading ${arkId} (attempt ${attempt + 1}/${maxRetries + 1})`);

                // Fetch with timeout
                const manifest = await Promise.race([
                    fetchManifestData(arkId, { forceRefresh, enrichMetadata }),
                    makeTimeoutPromise(timeout)
                ]);

                if (!manifest) {
                    throw new Error('Empty manifest');
                }

                // Success: store in cache and clear failure history
                try {
                    Cache.set(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId, manifest, CONFIG.CACHE_TTL_MS);
                } catch (e) {
                    console.warn('[ManifestLoader] Cache write error:', e);
                }

                _failureTimestamps.delete(arkId);
                notifyProgress(arkId, 'success');
                console.log(`[ManifestLoader] ✓ Loaded ${arkId}`);
                return manifest;

            } catch (error) {
                lastError = error;
                recordFailure(arkId);
                
                // Detect rate limiting (429)
                const isRateLimit = error.message && error.message.includes('429');

                if (attempt < maxRetries) {
                    let retryDelay;
                    
                    if (isRateLimit) {
                        // Rate limit: enforce strict global cooldown window
                        retryDelay = Math.min(
                            CONFIG.RATE_LIMIT_MAX_DELAY_MS,
                            CONFIG.RATE_LIMIT_MIN_DELAY_MS + (attempt * 60 * 1000)
                        );
                        setGlobalRateLimit(retryDelay);
                        console.warn(`[ManifestLoader] Rate limit detected for ${arkId}. Waiting ${retryDelay}ms before retry ${attempt + 1}...`);
                    } else {
                        // Normal errors: exponential backoff
                        retryDelay = CONFIG.RETRY_DELAYS_MS[Math.min(attempt, CONFIG.RETRY_DELAYS_MS.length - 1)];
                        console.warn(`[ManifestLoader] Attempt ${attempt + 1} failed for ${arkId}: ${error.message}. Retrying in ${retryDelay}ms...`);
                    }
                    
                    await sleep(retryDelay);
                    continue;
                }
            }
        }

        // All retries failed
        notifyProgress(arkId, 'error');
        const finalError = new Error(`Failed to load ${arkId} after ${maxRetries + 1} attempts: ${lastError?.message || 'Unknown error'}`);
        console.error('[ManifestLoader] ✗', finalError.message);
        throw finalError;
    })();

    // Store and deduplicate
    _inflightRequests.set(arkId, promise);
    promise
        .catch(() => {}) // Suppress unhandled rejection - callers deal with it
        .finally(() => {
            _inflightRequests.delete(arkId);
        });
    
    return promise;
}

export function isRateLimited() {
    return Date.now() < _globalRateLimitUntil;
}

export function getGlobalRateLimitRemainingMs() {
    return Math.max(0, _globalRateLimitUntil - Date.now());
}

/**
 * Load manifest for immediate modal opening (fast path)
 * More generous retry but same timeout
 */
export async function loadManifestForModal(arkId, options = {}) {
    return loadManifest(arkId, {
        timeout: CONFIG.SHORT_TIMEOUT_MS,
        maxRetries: 1,
        ...options
    });
}

/**
 * Load manifest for manual reload (slow path, more patient)
 * Extra retries and longer timeout for deliberate user action
 */
export async function loadManifestForReload(arkId, options = {}) {
    return loadManifest(arkId, {
        timeout: CONFIG.LONG_TIMEOUT_MS,
        maxRetries: 3,
        forceRefresh: true, // Always bypass cache on manual reload
        ...options
    });
}

/**
 * Load manifest for background prefetch (don't fail silently)
 * Less aggressive, can fail without noise
 */
export async function loadManifestForPrefetch(arkId, options = {}) {
    try {
        return await loadManifest(arkId, {
            timeout: CONFIG.SHORT_TIMEOUT_MS,
            maxRetries: 0, // Prefetch should be opportunistic and never hammer upstream
            enrichMetadata: false, // For badges we only need manifest-level info (pageCount), avoid extra OAI call
            ...options
        });
    } catch (e) {
        // Silently fail for prefetch - it's not critical
        console.debug('[ManifestLoader] Prefetch failed for', arkId);
        return null;
    }
}

/**
 * Invalidate cache for an ARK (used before manual reload)
 */
export function invalidateCache(arkId) {
    try {
        Cache.remove(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId);
    } catch (e) {
        console.debug('[ManifestLoader] Cache invalidation error:', e);
    }
}

/**
 * Clear all in-flight requests (useful for cleanup)
 */
export function cancelAllLoads() {
    _inflightRequests.clear();
    _progressCallbacks.clear();
}

/**
 * Get loading status for an ARK
 */
export function isLoading(arkId) {
    return _inflightRequests.has(arkId);
}

/**
 * Get recent failure count for an ARK
 */
export function getFailureCount(arkId) {
    const now = Date.now();
    const timestamps = _failureTimestamps.get(arkId) || [];
    return timestamps.filter(t => now - t < 2 * 60 * 1000).length;
}
