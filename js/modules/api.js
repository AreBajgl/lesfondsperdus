import { fetchWithFallback, extractIIIFValue } from './utils.js';
import * as Cache from './cache.js';

const BASE_SRU_URL = "https://gallica.bnf.fr/SRU";
const IIIF_MANIFEST_URL = "https://gallica.bnf.fr/iiif/";
const IIIF_IMAGE_BASE = "https://gallica.bnf.fr/iiif/";

const DATE_DEBUG_MODE = (() => {
    try {
        return typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debugDate');
    } catch (e) {
        return false;
    }
})();

function dateDebug(...args) {
    if (DATE_DEBUG_MODE) {
        console.log('[DateDebug]', ...args);
    }
}

let _lastSRUSearchContext = {
    explicitYearFilter: null,
    explicitYearFilterMode: null,
    explicitTypeFilterTerms: []
};

const GENERIC_TYPE_TERMS = [
    'document',
    'texte',
    'image',
    'image fixe',
    'ressource électronique',
    'objet numérique'
];

function normalizeTypeValue(value) {
    return String(value || '')
        .replace(/\s+/g, ' ')
        .replace(/^[-:–\s]+|[-:–\s]+$/g, '')
        .trim();
}

function dedupeTypes(values) {
    const seen = new Set();
    const ordered = [];

    values.forEach((value) => {
        const normalized = normalizeTypeValue(value);
        if (!normalized) return;
        const key = normalized.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        ordered.push(normalized);
    });

    return ordered;
}

function typeSpecificityScore(value) {
    const lower = String(value || '').toLowerCase();

    if (GENERIC_TYPE_TERMS.includes(lower)) return 100;
    if (lower.startsWith('image/')) return 95;
    if (lower.includes('format')) return 90;
    if (lower.split(' ').length <= 1) return 20;
    return 10;
}

function prioritizeTypes(values) {
    const deduped = dedupeTypes(values);
    return deduped.sort((left, right) => {
        const scoreLeft = typeSpecificityScore(left);
        const scoreRight = typeSpecificityScore(right);
        if (scoreLeft !== scoreRight) return scoreLeft - scoreRight;
        return left.localeCompare(right, 'fr', { sensitivity: 'base' });
    });
}

function toCqlSafeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/["“”]/g, ' ')
        .replace(/[()\[\]{}]/g, ' ')
        .replace(/[.,;:!?]/g, ' ')
        .replace(/--+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Récupère et structure les données d'un document Gallica via son Manifest IIIF.
 * Cette fonction enrichit également les métadonnées via OAI-PMH pour obtenir un type de document précis.
 * 
 * @param {string} arkId - L'identifiant ARK du document (ex: bpt6k12345).
 * @param {Object} options - Options de récupération.
 * @param {boolean} options.forceRefresh - Ignore le cache local si true.
 * @returns {Promise<Object>} Un objet contenant les métadonnées normalisées et les infos d'images.
 * @throws {Error} Si le manifest est invalide ou inaccessible.
 */
export async function fetchManifestData(arkId, options = {}) {
    const forceRefresh = !!(options && options.forceRefresh);
    const enrichMetadata = options && options.enrichMetadata !== false;

    // Vérifier le cache d'abord
    const cached = forceRefresh ? null : Cache.get(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId);
    if (!forceRefresh && cached) {
        console.log(`[API] Using cached manifest for ${arkId}`);
        return cached;
    }
    
    let manifestUrl = `${IIIF_MANIFEST_URL}${arkId}/manifest.json`;
    // Ajouter un ?nocache pour contourner le cache du serveur proxy lors d'un forceRefresh
    if (forceRefresh) {
        manifestUrl += `?nocache=${Date.now()}`;
    }
    const manifestData = await fetchWithFallback(manifestUrl);

    if (!manifestData || typeof manifestData !== 'object') {
        throw new Error(`Manifest JSON invalide pour ${arkId}`);
    }

    // --- Extraction des données IIIF ---
    // Supporte IIIF v2 (sequences) et v3 (structures - bien que rare sur Gallica pour l'instant)
    const sequences = manifestData.sequences || manifestData.structures;
    const canvases = sequences && sequences.length > 0 ? (sequences[0].canvases || []) : [];
    const pageCount = canvases.length;

    // 1. Extraction des métadonnées dans un objet normalisé
    const metadata = {};
    const metadataLists = {};
    (manifestData.metadata || []).forEach(item => {
        const label = extractIIIFValue(item.label);
        const value = extractIIIFValue(item.value);

        if (label && value) {
            // Normalise la clé (e.g., "Auteur du texte" -> "auteur_du_texte")
            const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
            const cleanValue = value.replace(/&amp;/g, '&');
            if (!metadata[key]) {
                metadata[key] = cleanValue;
            }
            if (!metadataLists[key]) {
                metadataLists[key] = [];
            }
            metadataLists[key].push(cleanValue);
        }
    });

    // 2. MAPPING FINAL DES CHAMPS (Adapté pour les structures Gallica/BnF)
    // PRIORITÉ AU TITRE DANS LES MÉTADONNÉES (car manifest.label contient souvent la cote sur Gallica)
    const title = metadata.title || extractIIIFValue(manifestData.label) || "Sans titre";
    const creator = metadata.auteur_du_texte || metadata.auteur || metadata.creator || "Inconnu";
    const date = metadata.date_d_édition || metadata.date || metadata.issued || "";
    const source = metadata.source || metadata.provenance || "Bibliothèque nationale de France";
    let subject = metadata.sujet || metadata.subject || metadata.matiere || metadata['mati_re'] || metadata.theme || metadata['th_me'] || "";
    let dewey = metadata.dewey || metadata['classification_dewey'] || metadata.classification || metadata['indice_dewey'] || "";

    // Extraction de la Cote et du Département depuis "Shelfmark" (ou "Cote")
    let rawCote = metadata.shelfmark || metadata.cote || "";
    let cote = "";
    let department = "";

    if (rawCote) {
        const parts = rawCote.split(',').map(s => s.trim());
        if (parts.length >= 3) {
            department = parts[1];
            cote = parts.slice(2).join(', ');
        } else if (parts.length === 2) {
            department = parts[0];
            cote = parts[1];
        } else {
            cote = rawCote;
        }
    }

    // --- Récupération et priorisation des Types ---
    // Le manifest peut contenir plusieurs lignes "Type" (ex: "image fixe", "dessin").
    const rawTypeCandidates = [
        ...(metadataLists.type || []),
        ...(metadataLists.type_de_document || []),
        ...(metadataLists.genre || []),
        ...(metadata.type ? [metadata.type] : []),
        ...(metadata.type_de_document ? [metadata.type_de_document] : [])
    ];

    let orderedTypes = prioritizeTypes(rawTypeCandidates);

    const metadataSource = enrichMetadata ? (manifestData.metadata || []).find(m => m.label === "Metadata Source") : null;
    if (metadataSource && metadataSource.value) {
        try {
            const oaiUrl = extractIIIFValue(metadataSource.value);
            if (oaiUrl && oaiUrl.includes('oai.bnf.fr')) {
                // On tente de récupérer le XML OAI
                // Note: fetchWithFallback gère le proxy
                const oaiXml = await fetchWithFallback(oaiUrl);
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(oaiXml, "text/xml");

                // On cherche les <dc:type xml:lang="fre"> pour enrichir la liste
                const types = xmlDoc.getElementsByTagName('dc:type');
                for (let t of types) {
                    if (t.getAttribute('xml:lang') === 'fre') {
                        const content = normalizeTypeValue(t.textContent || '');
                        if (content) {
                            rawTypeCandidates.push(content);
                        }
                    }
                }

                orderedTypes = prioritizeTypes(rawTypeCandidates);

                // Extraction des sujets depuis dc:subject
                const subjectElements = xmlDoc.getElementsByTagName('dc:subject');
                const subjectValues = [];
                let deweyFromSubjects = '';
                
                for (let s of subjectElements) {
                    const lang = s.getAttribute('xml:lang');
                    const content = (s.textContent || '').trim();
                    if (!content) continue;
                    
                    // Chercher classification Dewey (ex: "900", "940.53", "Histoire de France")
                    if (!deweyFromSubjects && /^\d{3}/.test(content)) {
                        deweyFromSubjects = content;
                    }
                    
                    // Garder tous les sujets en français ou sans langue
                    if (lang === 'fre' || lang === 'fr' || !lang) {
                        // Ignorer les codes Dewey purs dans la liste des sujets
                        if (!/^\d{3}(\.\d+)?$/.test(content)) {
                            subjectValues.push(content);
                        }
                    }
                }
                
                if (!subject && subjectValues.length > 0) {
                    subject = subjectValues.join(' ; ');
                }
                
                if (!dewey && deweyFromSubjects) {
                    dewey = deweyFromSubjects;
                }
            }
        } catch (e) {
            console.warn("Impossible de récupérer les métadonnées OAI détaillées:", e);
        }
    }

    const type = orderedTypes.length ? orderedTypes[0] : (metadata.format || "Non spécifié");

    // 3. Récupérer l'URL du service pour la vignette (première page)
    let firstImageServiceUrl = null;
    let pageUris = [];

    let imgWidth = 400;
    let imgHeight = 300;

    if (pageCount > 0) {
        pageUris = canvases.map((canvas, index) => {
            const images = canvas.images || [];
            const firstResource = images[0] ? images[0].resource : null;
            const firstService = firstResource ? (firstResource.service || (firstResource.services && firstResource.services[0])) : null;
            const serviceBase = firstService ? firstService['@id'] : null;

            // Capture dimensions of the first page for the thumbnail aspect ratio
            if (index === 0) {
                if (canvas.width && canvas.height) {
                    imgWidth = canvas.width;
                    imgHeight = canvas.height;
                } else if (firstResource && firstResource.width && firstResource.height) {
                    imgWidth = firstResource.width;
                    imgHeight = firstResource.height;
                }
            }

            if (!firstImageServiceUrl && serviceBase) {
                firstImageServiceUrl = serviceBase; // Capture le premier service pour la miniature
            }

            return {
                id: canvas['@id'],
                serviceBase: serviceBase,
            };
        });
    }

    const thumbnailUrl = firstImageServiceUrl
        ? `${firstImageServiceUrl}/full/400,/0/default.jpg`
        : `${IIIF_IMAGE_BASE}${arkId}/f1/full/400,/0/native.jpg`; // Fallback simple

    // LQIP: very small preview used for blur-up (improves perceived speed)
    const lqipUrl = firstImageServiceUrl
        ? `${firstImageServiceUrl}/full/40,/0/default.jpg`
        : `${IIIF_IMAGE_BASE}${arkId}/f1/full/40,/0/native.jpg`;

    // Créer array de sujets à partir de la string
    const subjects = subject ? subject.split(' ; ').map(s => s.trim()).filter(Boolean) : [];

    const result = {
        title, creator, date, source, subject, subjects, dewey, cote, department, type,
        types: orderedTypes,
        arkId,
        pageCount,
        thumbnailUrl,
        gallicaPageUrl: `https://gallica.bnf.fr/${arkId}`,
        pageUris,
        imgWidth,
        imgHeight,
        lqipUrl
    };
    
    return result;
}

/**
 * Effectue une recherche via l'API SRU de Gallica.
 * Filtre automatiquement pour ne récupérer que les documents visuels (images, cartes, etc.).
 * Utilise le cache pour les requêtes répétées.
 * 
 * @param {string} query - Le terme de recherche.
 * @param {number} startRecord - L'index de départ (pagination).
 * @param {number} maxRecords - Le nombre maximum de résultats à récupérer.
 * @returns {Promise<string>} Le XML brut de la réponse SRU.
 */
export async function fetchSRU(query, startRecord, maxRecords) {
    // Construction de la requête CQL (Contextual Query Language)
    // Mode explicite date : annee:1979 / année:1979 / year:1979 / date:1979
    const rawQuery = String(query || '').trim();
    const normalizedQuery = rawQuery.replace(/"/g, ' ');
    const explicitDateMatch = normalizedQuery.match(/^(annee|année|year|date)\s*:\s*(.+)$/i);
    const explicitBeforeMatch = normalizedQuery.match(/^(avant|before)\s*:\s*(.+)$/i);
    const explicitAfterMatch = normalizedQuery.match(/^(apres|après|after)\s*:\s*(.+)$/i);
    const explicitAuthorMatch = normalizedQuery.match(/^(auteur|author)\s*:\s*(.+)$/i);
    const explicitTitleMatch = normalizedQuery.match(/^(titre|title)\s*:\s*(.+)$/i);
    const explicitTypeMatch = normalizedQuery.match(/^(type)\s*:\s*(.+)$/i);
    const explicitSubjectMatch = normalizedQuery.match(/^(sujet|subject)\s*:\s*(.+)$/i);
    const explicitDeweyMatch = normalizedQuery.match(/^(dewey|classification)\s*:\s*(.+)$/i);

    const explicitDateValue = explicitDateMatch ? explicitDateMatch[2].trim() : '';
    const explicitBeforeValue = explicitBeforeMatch ? explicitBeforeMatch[2].trim() : '';
    const explicitAfterValue = explicitAfterMatch ? explicitAfterMatch[2].trim() : '';
    const explicitAuthorValue = explicitAuthorMatch ? explicitAuthorMatch[2].trim() : '';
    const explicitTitleValue = explicitTitleMatch ? explicitTitleMatch[2].trim() : '';
    const explicitTypeValue = explicitTypeMatch ? explicitTypeMatch[2].trim() : '';
    const explicitSubjectValue = explicitSubjectMatch ? explicitSubjectMatch[2].trim() : '';
    const explicitDeweyValue = explicitDeweyMatch ? explicitDeweyMatch[2].trim() : '';

    const safeDateValue = explicitDateValue.replace(/"/g, ' ');
    const safeBeforeValue = explicitBeforeValue.replace(/"/g, ' ');
    const safeAfterValue = explicitAfterValue.replace(/"/g, ' ');
    const safeAuthorValue = toCqlSafeText(explicitAuthorValue);
    const safeTitleValue = explicitTitleValue.replace(/"/g, ' ');
    const safeTypeValue = explicitTypeValue.replace(/"/g, ' ');
    const safeSubjectValue = toCqlSafeText(explicitSubjectValue);
    const safeDeweyValue = explicitDeweyValue.replace(/"/g, ' ');

    const normalizedTypeValue = safeTypeValue
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const typeVariants = Array.from(new Set([
        safeTypeValue,
        normalizedTypeValue,
        normalizedTypeValue.endsWith('s') ? normalizedTypeValue.slice(0, -1) : `${normalizedTypeValue}s`
    ].filter(Boolean)));

    const explicitDateYear = /^(1[5-9]\d{2}|20\d{2})$/.test(safeDateValue) ? safeDateValue : null;
    const explicitBeforeYear = /^(1[5-9]\d{2}|20\d{2})$/.test(safeBeforeValue) ? safeBeforeValue : null;
    const explicitAfterYear = /^(1[5-9]\d{2}|20\d{2})$/.test(safeAfterValue) ? safeAfterValue : null;

    let explicitYear = null;
    let explicitYearMode = null;
    if (explicitDateYear) {
        explicitYear = explicitDateYear;
        explicitYearMode = 'exact';
    } else if (explicitBeforeYear) {
        explicitYear = explicitBeforeYear;
        explicitYearMode = 'before';
    } else if (explicitAfterYear) {
        explicitYear = explicitAfterYear;
        explicitYearMode = 'after';
    }

    dateDebug('fetchSRU input', {
        query,
        normalizedQuery,
        explicitDateValue,
        explicitBeforeValue,
        explicitAfterValue,
        explicitAuthorValue,
        explicitTitleValue,
        explicitTypeValue,
        explicitSubjectValue,
        explicitDeweyValue,
        explicitYear,
        explicitYearMode,
        startRecord,
        maxRecords
    });

    // Contexte global utilisé par parseSRUResponse pour filtrer strictement les dates explicites
    _lastSRUSearchContext.explicitYearFilter = explicitYear;
    _lastSRUSearchContext.explicitYearFilterMode = explicitYearMode;
    _lastSRUSearchContext.explicitTypeFilterTerms = explicitTypeValue ? typeVariants : [];

    // Clé de cache versionnée pour invalider les anciennes réponses vides.
    // On inclut le mode (date/text) pour éviter tout mélange de stratégies.
    const cacheMode = explicitYearMode
        ? `date_${explicitYearMode}`
        : explicitAuthorValue
            ? 'author'
            : explicitTitleValue
                ? 'title'
                : explicitTypeValue
                    ? 'type'
                    : explicitSubjectValue
                        ? 'subject'
                        : explicitDeweyValue
                            ? 'dewey'
                            : 'text';
    const cacheKey = `v6_${cacheMode}_${normalizedQuery}_${startRecord}_${maxRecords}`;

    function getTotalRecordsFromXml(xmlText) {
        if (!xmlText) return 0;
        try {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
            const numNode = xmlDoc.getElementsByTagName('srw:numberOfRecords')[0];
            const total = numNode ? parseInt(numNode.textContent || '0', 10) : 0;
            return Number.isNaN(total) ? 0 : total;
        } catch (e) {
            return 0;
        }
    }

    // Vérifier le cache d'abord.
    // Pour les requêtes date explicites, on ignore les réponses cache à 0 résultat.
    const cached = Cache.get(Cache.CACHE_TYPES.SRU_RESULTS, cacheKey);
    if (cached) {
        dateDebug('cache hit', { cacheKey, explicitDateValue: !!explicitDateValue });
        const cachedTotal = getTotalRecordsFromXml(cached);
        const shouldBypassEmptyDateCache = !!explicitDateValue && cachedTotal <= 0;
        const shouldBypassEmptyTypeCache = !!explicitTypeValue && cachedTotal <= 0;

        if (!shouldBypassEmptyDateCache && !shouldBypassEmptyTypeCache) {
            console.log(`[API] Using cached SRU results for "${query}" (start: ${startRecord})`);
            return cached;
        }
        console.log(`[API] Ignoring empty cached SRU result for "${query}"`);
    }

    const visualTypesFilter = '(dc.type any "image" or dc.type any "carte" or dc.type any "photographie" or dc.type any "dessin" or dc.type any "estampe")';

    const authorTokens = safeAuthorValue
        .replace(/[;,/]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean);

    const authorPrimary = authorTokens.join(' ');
    const authorReversed = authorTokens.length > 1 ? [...authorTokens].reverse().join(' ') : '';

    let cqlQuery = `(gallica all "${normalizedQuery}") and ${visualTypesFilter}`;

    if (explicitDateValue || explicitBeforeValue || explicitAfterValue) {
        const dateProbeValue = explicitDateYear || explicitBeforeYear || explicitAfterYear || safeDateValue || safeBeforeValue || safeAfterValue;
        cqlQuery = `(dc.date any "${dateProbeValue}") and ${visualTypesFilter}`;
    } else if (explicitAuthorValue && authorPrimary) {
        const authorParts = [
            `(dc.creator all "${authorPrimary}")`,
            `(dc.contributor all "${authorPrimary}")`
        ];
        if (authorReversed) {
            authorParts.push(`(dc.creator all "${authorReversed}")`);
            authorParts.push(`(dc.contributor all "${authorReversed}")`);
        }
        cqlQuery = `(${authorParts.join(' or ')}) and ${visualTypesFilter}`;
    } else if (explicitTitleValue) {
        cqlQuery = `(dc.title all "${safeTitleValue}") and ${visualTypesFilter}`;
    } else if (explicitTypeValue) {
        const strictTypeClauses = typeVariants.map((variant) => `(dc.type any "${variant}")`);
        cqlQuery = `(${strictTypeClauses.join(' or ')}) and ${visualTypesFilter}`;
    } else if (explicitSubjectValue) {
        cqlQuery = `(dc.subject all "${safeSubjectValue}") and ${visualTypesFilter}`;
    } else if (explicitDeweyValue) {
        cqlQuery = `(dc.subject all "${safeDeweyValue}") and ${visualTypesFilter}`;
    }

    dateDebug('primary CQL', cqlQuery);

    const params = new URLSearchParams({
        "operation": "searchRetrieve",
        "version": "1.2",
        "query": cqlQuery,
        "maximumRecords": maxRecords,
        "startRecord": startRecord
    });


    const sruUrl = `${BASE_SRU_URL}?${params.toString()}`;
    let xmlResult = await fetchWithFallback(sruUrl);
    dateDebug('primary URL', sruUrl);

    // Fallback pour mode date explicite: si 0 résultat avec filtre visuel,
    // relancer en date pure (plus permissif) pour éviter les faux "aucun résultat".
    if (explicitDateValue || explicitBeforeValue || explicitAfterValue) {
        const total = getTotalRecordsFromXml(xmlResult);
        dateDebug('primary total', total);

        if (!total || Number.isNaN(total)) {
            const fallbackValue = explicitDateYear || explicitBeforeYear || explicitAfterYear || safeDateValue || safeBeforeValue || safeAfterValue;
            const fallbackQuery = `(dc.date any "${fallbackValue}")`;
            const fallbackParams = new URLSearchParams({
                operation: 'searchRetrieve',
                version: '1.2',
                query: fallbackQuery,
                maximumRecords: maxRecords,
                startRecord: startRecord
            });
            const fallbackUrl = `${BASE_SRU_URL}?${fallbackParams.toString()}`;
            xmlResult = await fetchWithFallback(fallbackUrl);
            dateDebug('fallback date URL', fallbackUrl);

            // Dernier recours pour année explicite: recherche large + filtrage local sur dc:date.
            const fallbackTotal = getTotalRecordsFromXml(xmlResult);
            dateDebug('fallback date total', fallbackTotal);
            if (explicitYear && (!fallbackTotal || Number.isNaN(fallbackTotal))) {
                const broadFallbackQuery = `(gallica all "${explicitYear}") and ${visualTypesFilter}`;
                const broadFallbackParams = new URLSearchParams({
                    operation: 'searchRetrieve',
                    version: '1.2',
                    query: broadFallbackQuery,
                    maximumRecords: maxRecords,
                    startRecord: startRecord
                });
                const broadFallbackUrl = `${BASE_SRU_URL}?${broadFallbackParams.toString()}`;
                xmlResult = await fetchWithFallback(broadFallbackUrl);
                dateDebug('fallback broad URL', broadFallbackUrl);
            }
        }
    }

    // Fallback pour mode type explicite : certains enregistrements sont mal indexés dans dc:type,
    // on bascule vers une recherche texte plus large tout en conservant le filtre visuel.
    if (explicitTypeValue) {
        const total = getTotalRecordsFromXml(xmlResult);
        if (!total || Number.isNaN(total)) {
            const broadTypeClauses = typeVariants.map((variant) => `(gallica all "${variant}")`);
            const broadTypeQuery = `(${broadTypeClauses.join(' or ')}) and ${visualTypesFilter}`;
            const broadTypeParams = new URLSearchParams({
                operation: 'searchRetrieve',
                version: '1.2',
                query: broadTypeQuery,
                maximumRecords: maxRecords,
                startRecord: startRecord
            });
            const broadTypeUrl = `${BASE_SRU_URL}?${broadTypeParams.toString()}`;
            xmlResult = await fetchWithFallback(broadTypeUrl);

            const broadTotal = getTotalRecordsFromXml(xmlResult);
            if (!broadTotal || Number.isNaN(broadTotal)) {
                const finalTypeQuery = `(${broadTypeClauses.join(' or ')})`;
                const finalTypeParams = new URLSearchParams({
                    operation: 'searchRetrieve',
                    version: '1.2',
                    query: finalTypeQuery,
                    maximumRecords: maxRecords,
                    startRecord: startRecord
                });
                const finalTypeUrl = `${BASE_SRU_URL}?${finalTypeParams.toString()}`;
                xmlResult = await fetchWithFallback(finalTypeUrl);
            }
        }
    }
    
    // Stocker dans le cache (TTL: 1 heure pour les résultats de recherche)
    Cache.set(Cache.CACHE_TYPES.SRU_RESULTS, cacheKey, xmlResult, 60 * 60 * 1000);
    
    return xmlResult;
}

/**
 * Parse la réponse XML du SRU pour extraire les identifiants ARK.
 * 
 * @param {string} xmlText - Le contenu XML de la réponse SRU.
 * @returns {Array<string>} Une liste d'identifiants ARK (ex: ["bpt6k...", ...]).
 */
export function parseSRUResponse(xmlText) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, "text/xml");
    const records = xmlDoc.getElementsByTagName('srw:record');
    const arkIds = [];
    const yearFilter = _lastSRUSearchContext.explicitYearFilter;
    const yearFilterMode = _lastSRUSearchContext.explicitYearFilterMode;
    const typeFilterTerms = Array.isArray(_lastSRUSearchContext.explicitTypeFilterTerms)
        ? _lastSRUSearchContext.explicitTypeFilterTerms
        : [];
    const recordCount = records.length;
    const multiPageArkIds = [];
    const pageCountsMap = {};

    function extractPageCountFromFormat(rawFormatValues) {
        let maxPages = 0;
        for (const raw of rawFormatValues) {
            const value = String(raw || '');
            const valueLower = value.toLowerCase();
            
            // Pattern prioritaire : "Nombre total de vues : 114"
            const vuesMatch = value.match(/nombre\s+total\s+de\s+vues\s*:\s*(\d{1,5})/i);
            if (vuesMatch) {
                const pages = parseInt(vuesMatch[1], 10);
                if (!Number.isNaN(pages)) {
                    return pages; // Retour immédiat si trouvé (le plus fiable)
                }
            }
            
            // Patterns alternatifs (moins fiables)
            const patterns = [
                /(\d{1,5})\s*p\./g,
                /(\d{1,5})\s*pages?/g,
                /(\d{1,5})\s*p\b/g
            ];

            for (const pattern of patterns) {
                let match;
                while ((match = pattern.exec(valueLower)) !== null) {
                    const pages = parseInt(match[1], 10);
                    if (!Number.isNaN(pages)) {
                        maxPages = Math.max(maxPages, pages);
                    }
                }
            }
        }
        return maxPages;
    }

    function extractYears(values) {
        const years = [];
        values.forEach((value) => {
            const matches = String(value).match(/(1[5-9]\d{2}|20\d{2})/g);
            if (matches) {
                matches.forEach((m) => {
                    const n = parseInt(m, 10);
                    if (!Number.isNaN(n)) years.push(n);
                });
            }
        });
        return years;
    }

    function matchesYearMode(values, filterYear, filterMode) {
        if (!filterYear || !filterMode) return true;
        const target = parseInt(filterYear, 10);
        if (Number.isNaN(target)) return true;

        const years = extractYears(values);
        if (!years.length) return false;

        if (filterMode === 'exact') {
            return years.some((y) => y === target);
        }
        if (filterMode === 'before') {
            return years.some((y) => y <= target);
        }
        if (filterMode === 'after') {
            return years.some((y) => y >= target);
        }
        return true;
    }

    function normalizeText(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    function matchesTypeTerms(values, terms) {
        if (!terms || !terms.length) return true;
        if (!values || !values.length) return false;

        const normalizedValues = values
            .map(normalizeText)
            .filter(Boolean);

        if (!normalizedValues.length) return false;

        const normalizedTerms = terms
            .map(normalizeText)
            .filter(Boolean);

        return normalizedTerms.some((term) => {
            return normalizedValues.some((value) => {
                return value === term || value.includes(term) || term.includes(value);
            });
        });
    }

    // Try to read the total number of results (SRU returns <srw:numberOfRecords>)
    let totalRecords = null;
    const numNodes = xmlDoc.getElementsByTagName('srw:numberOfRecords');
    if (numNodes && numNodes.length > 0) {
        const txt = numNodes[0].textContent;
        const n = parseInt(txt, 10);
        if (!isNaN(n)) totalRecords = n;
    }

    dateDebug('parse start', {
        yearFilter,
        yearFilterMode,
        totalRecords,
        recordCount
    });

    let filteredOutByYear = 0;
    const keptSamples = [];
    const rejectedSamples = [];

    Array.from(records).forEach(record => {
        const recordData = record.getElementsByTagName('srw:recordData')[0];
        if (!recordData) return;

        if (yearFilter) {
            const dateNodes = Array.from(recordData.getElementsByTagName('dc:date'));
            const dateValues = dateNodes.map((d) => (d.textContent || '').trim()).filter(Boolean);
            const hasMatchingYear = matchesYearMode(dateValues, yearFilter, yearFilterMode || 'exact');

            if (!hasMatchingYear) {
                filteredOutByYear += 1;
                if (rejectedSamples.length < 5) {
                    rejectedSamples.push({ dateValues });
                }
                return;
            }

            if (keptSamples.length < 5) {
                keptSamples.push({ dateValues });
            }
        }

        if (typeFilterTerms.length) {
            const typeNodes = Array.from(recordData.getElementsByTagName('dc:type'));
            const typeValues = typeNodes.map((node) => (node.textContent || '').trim()).filter(Boolean);
            const hasMatchingType = matchesTypeTerms(typeValues, typeFilterTerms);

            if (!hasMatchingType) {
                return;
            }
        }

        const identifiers = recordData.getElementsByTagName('dc:identifier');
        let arkId = null;

        // On cherche l'identifiant qui ressemble à un ARK Gallica
        for (let idNode of identifiers) {
            const txt = idNode.textContent;
            if (txt.includes('ark:/12148/')) {
                const match = txt.match(/(ark:\/12148\/[a-z0-9]+)/);
                if (match) {
                    arkId = match[1];
                    break;
                }
            }
        }

        if (arkId) {
            arkIds.push(arkId);

            const formatNodes = Array.from(recordData.getElementsByTagName('dc:format'));
            const rawFormatValues = formatNodes
                .map((node) => (node.textContent || '').trim())
                .filter(Boolean);
            const pageCountFromFormat = extractPageCountFromFormat(rawFormatValues);
            const isLikelyMultipage = pageCountFromFormat > 1;

            if (pageCountFromFormat > 0) {
                pageCountsMap[arkId] = pageCountFromFormat;
            }

            if (isLikelyMultipage) {
                multiPageArkIds.push(arkId);
            }
        }
    });

    if (yearFilter) {
        dateDebug('parse year filter summary', {
            yearFilter,
            yearFilterMode,
            recordCount,
            kept: arkIds.length,
            filteredOutByYear,
            keptSamples,
            rejectedSamples
        });
    }

    if (typeFilterTerms.length) {
        dateDebug('parse type filter summary', {
            typeFilterTerms,
            recordCount,
            kept: arkIds.length
        });
    }

    return { arkIds, totalRecords, recordCount, multiPageArkIds, pageCountsMap };
}

/**
 * Parse la réponse SRU pour extraire des suggestions (titre + ark).
 * Retourne un tableau d'objets { ark, title } limités aux enregistrements trouvés.
 */
export function parseSRUSuggestions(xmlText) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
    const records = xmlDoc.getElementsByTagName('srw:record');

    const suggestions = [];

    Array.from(records).forEach(record => {
        const recordData = record.getElementsByTagName('srw:recordData')[0];
        if (!recordData) return;

        const identifiers = recordData.getElementsByTagName('dc:identifier');
        let arkId = null;
        for (let idNode of identifiers) {
            const txt = idNode.textContent;
            if (txt.includes('ark:/12148/')) {
                const match = txt.match(/(ark:\/12148\/[a-z0-9]+)/);
                if (match) {
                    arkId = match[1];
                    break;
                }
            }
        }

        // Try to get a dc:title
        let title = '';
        const titles = recordData.getElementsByTagName('dc:title');
        if (titles && titles.length > 0) {
            title = titles[0].textContent.trim();
        }

        if (arkId) suggestions.push({ ark: arkId, title: title || arkId });
    });

    return suggestions;
}
