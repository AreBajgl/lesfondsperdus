/**
 * Module pour gérer les messages ludiques d'attente.
 * Affiche des messages aléatoires qui changent à intervalle régulier pendant le chargement.
 */

import { getLoadingMessages } from './i18n.js';

let _loadingInterval = null;
let _messageIndex = 0;

/**
 * Démarre le cycle de messages d'attente.
 * @param {HTMLElement} loaderTextElement - L'élément HTML où afficher les messages
 * @param {number} intervalMs - Intervalle en millisecondes (défaut 2500ms)
 */
export function startLoadingMessages(loaderTextElement, intervalMs = 2500) {
    if (!loaderTextElement) return;
    const loadingMessages = getLoadingMessages();
    if (!loadingMessages || loadingMessages.length === 0) return;
    
    // Afficher immédiatement le premier message
    _messageIndex = Math.floor(Math.random() * loadingMessages.length);
    loaderTextElement.textContent = loadingMessages[_messageIndex];
    
    // Changer le message à intervalle régulier
    _loadingInterval = setInterval(() => {
        const refreshedMessages = getLoadingMessages();
        if (!refreshedMessages || refreshedMessages.length === 0) return;
        _messageIndex = Math.floor(Math.random() * refreshedMessages.length);
        loaderTextElement.textContent = refreshedMessages[_messageIndex];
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
