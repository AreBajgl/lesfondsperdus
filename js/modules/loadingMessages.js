/**
 * Module pour gérer les messages ludiques d'attente.
 * Affiche des messages aléatoires qui changent à intervalle régulier pendant le chargement.
 */

const LOADING_MESSAGES = [
    "🔍 Fouille dans les archives Gallica...",
    "📚 Les moines copistes travaillent dur...",
    "⏳ Chargement du temps passe-t-il plus vite en lisant?",
    "🎭 Patience, c'est une vertu gallicienne...",
    "🗂️ Trions les milliers de documents...",
    "✨ Magie des algorithmes en cours...",
    "📖 Qu'est-ce qu'on attend? Un bon livre!",
    "🏛️ La BnF vérifie ses étagères...",
    "🔄 Synchronisation des mondes numériques...",
    "💫 Les pixels se rangent en silence...",
    "📰 Les journalistes anciens reportent leurs trouvailles...",
    "🎨 Les illustrateurs virtuels finalisent les détails...",
    "🧳 Voyages dans le temps numérique...",
    "🔐 Déverrouillage des trésors cachés...",
    "⚡ Électrisant, n'est-ce pas?",
    "🌍 Traversée du monde en quelques secondes...",
    "👨‍💼 Les libraires numériques font l'inventaire...",
    "🎪 Un spectacle de données se prépare...",
    "🚀 Décollage imminent...",
    "🎯 On vise juste...",
    "💎 Polissage des joyaux de Gallica...",
    "🎬 Scène en cours de préparation...",
    "🌟 Des étoiles s'allument...",
    "🎼 La symphonie des serveurs joue...",
    "🍕 Même les serveurs ont faim de données...",
    "🎪 Cirque numérique en action...",
    "🏃 Les bits courent aussi vite que possible...",
    "🎁 Surprise en préparation...",
    "🧭 Navigation entre les archives...",
    "💼 Les dossiers sont presque ouverts...",
    "🌈 Peindre l'arc-en-ciel des résultats...",
    "🎯 Précision laser sur les documents...",
    "🚁 Survol des collections...",
    "🎭 Rideau sur le chargement...",
];

let _loadingInterval = null;
let _messageIndex = 0;

/**
 * Démarre le cycle de messages d'attente.
 * @param {HTMLElement} loaderTextElement - L'élément HTML où afficher les messages
 * @param {number} intervalMs - Intervalle en millisecondes (défaut 2500ms)
 */
export function startLoadingMessages(loaderTextElement, intervalMs = 2500) {
    if (!loaderTextElement) return;
    
    // Afficher immédiatement le premier message
    _messageIndex = Math.floor(Math.random() * LOADING_MESSAGES.length);
    loaderTextElement.textContent = LOADING_MESSAGES[_messageIndex];
    
    // Changer le message à intervalle régulier
    _loadingInterval = setInterval(() => {
        _messageIndex = Math.floor(Math.random() * LOADING_MESSAGES.length);
        loaderTextElement.textContent = LOADING_MESSAGES[_messageIndex];
    }, intervalMs);
}

/**
 * Arrête le cycle de messages d'attente.
 */
export function stopLoadingMessages() {
    if (_loadingInterval) {
        clearInterval(_loadingInterval);
        _loadingInterval = null;
    }
}
