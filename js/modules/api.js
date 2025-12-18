import { fetchWithFallback, extractIIIFValue } from './utils.js';
import * as Cache from './cache.js';

const BASE_SRU_URL = "https://gallica.bnf.fr/SRU";
const IIIF_MANIFEST_URL = "https://gallica.bnf.fr/iiif/";
const IIIF_IMAGE_BASE = "https://gallica.bnf.fr/iiif/";

/**
 * Récupère et structure les données d'un document Gallica via son Manifest IIIF.
 * Cette fonction enrichit également les métadonnées via OAI-PMH pour obtenir un type de document précis.
 * 
 * @param {string} arkId - L'identifiant ARK du document (ex: bpt6k12345).
 * @returns {Promise<Object>} Un objet contenant les métadonnées normalisées et les infos d'images.
 * @throws {Error} Si le manifest est invalide ou inaccessible.
 */
export async function fetchManifestData(arkId) {
    // Vérifier le cache d'abord
    const cached = Cache.get(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId);
    if (cached) {
        console.log(`[API] Using cached manifest for ${arkId}`);
        return cached;
    }
    
    const manifestUrl = `${IIIF_MANIFEST_URL}${arkId}/manifest.json`;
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
    (manifestData.metadata || []).forEach(item => {
        const label = extractIIIFValue(item.label);
        const value = extractIIIFValue(item.value);

        if (label && value) {
            // Normalise la clé (e.g., "Auteur du texte" -> "auteur_du_texte")
            const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
            metadata[key] = value.replace(/&amp;/g, '&');
        }
    });

    // 2. MAPPING FINAL DES CHAMPS (Adapté pour les structures Gallica/BnF)
    // PRIORITÉ AU TITRE DANS LES MÉTADONNÉES (car manifest.label contient souvent la cote sur Gallica)
    const title = metadata.title || extractIIIFValue(manifestData.label) || "Sans titre";
    const creator = metadata.auteur_du_texte || metadata.auteur || metadata.creator || "Inconnu";
    const date = metadata.date_d_édition || metadata.date || metadata.issued || "";
    const source = metadata.source || metadata.provenance || "Bibliothèque nationale de France";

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

    // --- Récupération du Type précis via OAI-PMH (si lien disponible) ---
    // Le manifest simplifie souvent le type en "image". Pour avoir "photographie", il faut aller chercher la notice OAI.
    let type = metadata.type || metadata.type_de_document || metadata.format || "Non spécifié";

    const metadataSource = (manifestData.metadata || []).find(m => m.label === "Metadata Source");
    if (metadataSource && metadataSource.value) {
        try {
            const oaiUrl = extractIIIFValue(metadataSource.value);
            if (oaiUrl && oaiUrl.includes('oai.bnf.fr')) {
                // On tente de récupérer le XML OAI
                // Note: fetchWithFallback gère le proxy
                const oaiXml = await fetchWithFallback(oaiUrl);
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(oaiXml, "text/xml");

                // On cherche <dc:type xml:lang="fre">
                const types = xmlDoc.getElementsByTagName('dc:type');
                for (let t of types) {
                    if (t.getAttribute('xml:lang') === 'fre') {
                        const val = t.textContent.toLowerCase();
                        // On privilégie les types spécifiques
                        if (['photographie', 'estampe', 'carte', 'manuscrit', 'monnaie', 'objet', 'presse'].includes(val)) {
                            type = t.textContent; // On garde la casse d'origine ou on capitalise ?
                            // Capitalize first letter
                            type = type.charAt(0).toUpperCase() + type.slice(1);
                            break;
                        }
                    }
                }
            }
        } catch (e) {
            console.warn("Impossible de récupérer les métadonnées OAI détaillées pour le type:", e);
        }
    }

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

    const result = {
        title, creator, date, source, cote, department, type,
        arkId,
        pageCount,
        thumbnailUrl,
        gallicaPageUrl: `https://gallica.bnf.fr/${arkId}`,
        pageUris,
        imgWidth,
        imgHeight,
        lqipUrl
    };
    
    // Stocker dans le cache (TTL: 7 jours pour les manifests)
    Cache.set(Cache.CACHE_TYPES.IIIF_MANIFEST, arkId, result, 7 * 24 * 60 * 60 * 1000);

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
    // Créer une clé de cache unique pour cette requête
    const cacheKey = `${query}_${startRecord}_${maxRecords}`;
    
    // Vérifier le cache d'abord
    const cached = Cache.get(Cache.CACHE_TYPES.SRU_RESULTS, cacheKey);
    if (cached) {
        console.log(`[API] Using cached SRU results for "${query}" (start: ${startRecord})`);
        return cached;
    }
    
    // Construction de la requête CQL (Contextual Query Language)
    // AMÉLIORATION: Recherche intelligente par mots individuels au lieu de phrase exacte
    
    let searchQuery;
    const trimmedQuery = query.trim();
    
    // Si la requête est entre guillemets, recherche exacte
    if (trimmedQuery.startsWith('"') && trimmedQuery.endsWith('"')) {
        const exactPhrase = trimmedQuery.slice(1, -1);
        searchQuery = `gallica all "${exactPhrase}"`;
    } 
    // Sinon, séparer les mots et chercher chacun (AND) pour plus de tolérance
    else {
        const words = trimmedQuery.split(/\s+/).filter(w => w.length > 0);
        
        if (words.length === 1) {
            // Un seul mot: recherche simple avec wildcard pour variantes
            searchQuery = `gallica all "${words[0]}"`;
        } else {
            // Plusieurs mots: tous doivent être présents (AND)
            searchQuery = words.map(word => `gallica all "${word}"`).join(' and ');
        }
    }
    
    // Combiner avec le filtre de type visuel
    const cqlQuery = `(${searchQuery}) and (dc.type any "image" or dc.type any "carte" or dc.type any "photographie" or dc.type any "dessin" or dc.type any "estampe")`;

    const params = new URLSearchParams({
        "operation": "searchRetrieve",
        "version": "1.2",
        "query": cqlQuery,
        "maximumRecords": maxRecords,
        "startRecord": startRecord,
        "sortKeys": "score,,1"  // Tri par pertinence (score décroissant)
    });

    const sruUrl = `${BASE_SRU_URL}?${params.toString()}`;
    const xmlResult = await fetchWithFallback(sruUrl);
    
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

    // Try to read the total number of results (SRU returns <srw:numberOfRecords>)
    let totalRecords = null;
    const numNodes = xmlDoc.getElementsByTagName('srw:numberOfRecords');
    if (numNodes && numNodes.length > 0) {
        const txt = numNodes[0].textContent;
        const n = parseInt(txt, 10);
        if (!isNaN(n)) totalRecords = n;
    }

    Array.from(records).forEach(record => {
        const recordData = record.getElementsByTagName('srw:recordData')[0];
        if (!recordData) return;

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
        }
    });

    return { arkIds, totalRecords };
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

/**
 * Récupère des suggestions de recherche basées sur une requête partielle.
 * Retourne rapidement un nombre limité de résultats pour l'autocomplete.
 * 
 * @param {string} partialQuery - La requête partielle de l'utilisateur
 * @returns {Promise<Array<{ark: string, title: string}>>} Liste de suggestions
 */
export async function fetchSuggestions(partialQuery) {
    if (!partialQuery || partialQuery.length < 3) {
        return []; // Pas de suggestions pour moins de 3 caractères
    }
    
    // Construction intelligente de la requête :
    // - Si plusieurs mots : chercher tous les mots complets + dernier mot avec wildcard
    // - Si un seul mot : chercher avec wildcard
    const trimmed = partialQuery.trim();
    const words = trimmed.split(/\s+/);
    
    let searchQuery;
    if (words.length === 1) {
        // Un seul mot : recherche simple avec wildcard
        searchQuery = `gallica all "${words[0]}*"`;
    } else {
        // Plusieurs mots : tous les mots complets (AND) + dernier mot avec wildcard
        const completeWords = words.slice(0, -1);
        const lastWord = words[words.length - 1];
        
        const completeQueries = completeWords.map(w => `gallica all "${w}"`);
        const lastWordQuery = `gallica all "${lastWord}*"`;
        
        searchQuery = [...completeQueries, lastWordQuery].join(' and ');
    }
    
    const cqlQuery = `(${searchQuery}) and (dc.type any "image" or dc.type any "carte" or dc.type any "photographie" or dc.type any "dessin" or dc.type any "estampe")`;
    
    const params = new URLSearchParams({
        "operation": "searchRetrieve",
        "version": "1.2",
        "query": cqlQuery,
        "maximumRecords": "8",  // Plus de suggestions pour filtrer ensuite
        "startRecord": "1",
        "sortKeys": "score,,1"  // Tri par pertinence
    });
    
    try {
        const sruUrl = `${BASE_SRU_URL}?${params.toString()}`;
        const xmlText = await fetchWithFallback(sruUrl);
        const suggestions = parseSRUSuggestions(xmlText);
        return suggestions;
    } catch (error) {
        console.error("[API] Failed to fetch suggestions:", error);
        return [];
    }
}
