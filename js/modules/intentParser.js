// Analyseur d'intention pour recherche en langage naturel
// Détecte des patterns de recherche courants et les transforme en requêtes structurées

/**
 * Patterns de recherche avec leurs transformations
 * Chaque pattern a une regex et une fonction de transformation
 */
const INTENT_PATTERNS = [
    // "photos de [lieu] en [année]" → "[lieu] date:[année] type:photographie"
    {
        regex: /photos?\s+(?:de\s+|d')([^0-9]+?)\s+(?:en|de|année)\s+(\d{4})/i,
        transform: (match) => `${match[1].trim()} date:${match[2]} type:photographie`
    },
    
    // "cartes de [lieu]" → "[lieu] type:carte"
    {
        regex: /cartes?\s+(?:de\s+|d')(.+)/i,
        transform: (match) => `${match[1].trim()} type:carte`
    },
    
    // "portraits du [siècle]" → "type:portrait date:[période]"
    {
        regex: /portraits?\s+du\s+(\d+)(?:e|ème|eme)?\s+siècle/i,
        transform: (match) => {
            const century = parseInt(match[1]);
            const startYear = (century - 1) * 100;
            const endYear = century * 100 - 1;
            return `type:portrait apres:${startYear} avant:${endYear}`;
        }
    },
    
    // "gravures de [auteur]" → "auteur:[auteur] type:gravure"
    {
        regex: /gravures?\s+(?:de\s+|d')(.+)/i,
        transform: (match) => `auteur:${match[1].trim()} type:gravure`
    },
    
    // "livres de [auteur]" → "auteur:[auteur] type:livre"
    {
        regex: /livres?\s+(?:de\s+|d'|par\s+)(.+)/i,
        transform: (match) => `auteur:${match[1].trim()} type:livre`
    },
    
    // "affiches [année]" → "type:affiche date:[année]"
    {
        regex: /affiches?\s+(?:de\s+|en\s+)?(\d{4})/i,
        transform: (match) => `type:affiche date:${match[1]}`
    },
    
    // "[lieu] en [année]" → "[lieu] date:[année]"
    {
        regex: /(.+?)\s+(?:en|année)\s+(\d{4})/i,
        transform: (match) => `${match[1].trim()} date:${match[2]}`
    },
    
    // "avant [année]" → "avant:[année]"
    {
        regex: /^avant\s+(\d{4})/i,
        transform: (match) => `avant:${match[1]}`
    },
    
    // "après [année]" → "apres:[année]"
    {
        regex: /^après\s+(\d{4})/i,
        transform: (match) => `apres:${match[1]}`
    },
    
    // "documents de [auteur]" → "auteur:[auteur]"
    {
        regex: /documents?\s+(?:de\s+|d'|par\s+)(.+)/i,
        transform: (match) => `auteur:${match[1].trim()}`
    },
    
    // "manuscrits médiévaux" → "type:manuscrit avant:1500"
    {
        regex: /manuscrits?\s+médiévaux?/i,
        transform: () => `type:manuscrit avant:1500`
    },
    
    // "estampes japonaises" → "type:estampe japon"
    {
        regex: /estampes?\s+japonaises?/i,
        transform: () => `type:estampe japon`
    },
    
    // "presse ancienne" → "type:presse avant:1950"
    {
        regex: /presse\s+ancienne?/i,
        transform: () => `type:presse avant:1950`
    },
    
    // "photographies anciennes de [lieu]" → "[lieu] type:photographie avant:1950"
    {
        regex: /photos?\s+anciennes?\s+(?:de\s+|d')(.+)/i,
        transform: (match) => `${match[1].trim()} type:photographie avant:1950`
    },
    
    // "cartes postales de [lieu]" → "[lieu] type:carte postale"
    {
        regex: /cartes?\s+postales?\s+(?:de\s+|d')(.+)/i,
        transform: (match) => `${match[1].trim()} type:carte postale`
    },
    
    // "plans de [ville]" → "[ville] type:plan"
    {
        regex: /plans?\s+(?:de\s+|d')(.+)/i,
        transform: (match) => `${match[1].trim()} type:plan`
    },
    
    // "affiches anciennes" → "type:affiche avant:1950"
    {
        regex: /affiches?\s+anciennes?/i,
        transform: () => `type:affiche avant:1950`
    },
    
    // "revues du [siècle]" → "type:revue date:[période]"
    {
        regex: /revues?\s+du\s+(\d+)(?:e|ème|eme)?\s+siècle/i,
        transform: (match) => {
            const century = parseInt(match[1]);
            const startYear = (century - 1) * 100;
            const endYear = century * 100 - 1;
            return `type:revue apres:${startYear} avant:${endYear}`;
        }
    }
];

/**
 * Analyse une requête en langage naturel et tente de la transformer
 * en requête structurée avec des préfixes explicites
 * 
 * @param {string} query - La requête utilisateur
 * @returns {Object} { detected: boolean, original: string, transformed: string }
 */
export function parseIntent(query) {
    if (!query || typeof query !== 'string') {
        return { detected: false, original: query, transformed: query };
    }
    
    const trimmed = query.trim();
    
    // Si la requête contient déjà des préfixes explicites, ne pas transformer
    const hasExplicitMode = /\b(date|année|year|avant|apres|après|auteur|author|titre|title|type|sujet|subject):/i.test(trimmed);
    if (hasExplicitMode) {
        return { detected: false, original: trimmed, transformed: trimmed };
    }
    
    // Tester chaque pattern
    for (const pattern of INTENT_PATTERNS) {
        const match = trimmed.match(pattern.regex);
        if (match) {
            const transformed = pattern.transform(match);
            console.log('[IntentParser] Detected pattern:', pattern.regex.toString());
            console.log('[IntentParser] Original:', trimmed);
            console.log('[IntentParser] Transformed:', transformed);
            
            return {
                detected: true,
                original: trimmed,
                transformed: transformed
            };
        }
    }
    
    // Aucun pattern détecté, retourner la requête originale
    return { detected: false, original: trimmed, transformed: trimmed };
}

/**
 * Vérifie si une requête peut être interprétée
 * @param {string} query
 * @returns {boolean}
 */
export function canParseIntent(query) {
    const result = parseIntent(query);
    return result.detected;
}
