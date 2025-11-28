const manifestData = {
    "metadata": [{
        "label": "Repository",
        "value": "Bibliothèque nationale de France"
    }, {
        "label": "Digitised by",
        "value": "Bibliothèque nationale de France"
    }, {
        "label": "Source Images",
        "value": "https://gallica.bnf.fr/ark:/12148/btv1b550076223"
    }, {
        "label": "Metadata Source",
        "value": "http://oai.bnf.fr/oai2/OAIHandler?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:bnf.fr:gallica/ark:/12148/btv1b550076223"
    }, {
        "label": "Shelfmark",
        "value": "Bibliothèque nationale de France, département Cartes et plans, GE DD-1948 (RES)"
    }, {
        "label": "Title",
        "value": "Astronomicum Caesareum / Peter Apianus"
    }, {
        "label": "Date",
        "value": "1532"
    }, {
        "label": "Language",
        "value": "latin"
    }, {
        "label": "Format",
        "value": [{
            "@value": "Un volume constitué de feuillets gravés et imprimés montés sur onglet : Gravures sur bois coloriées, volvelles ; In-F°"
        }, {
            "@value": "image/jpeg"
        }, {
            "@value": "Nombre total de vues :  114"
        }]
    }, {
        "label": "Creator",
        "value": "Apian, Petrus (1495-1551). Auteur du texte"
    }, {
        "label": "Relation",
        "value": "Notice du catalogue : http://catalogue.bnf.fr/ark:/12148/cb40774229c"
    }, {
        "label": "Type",
        "value": "Carte"
    }]
};

function extractIIIFValue(field) {
    if (!field) return '';
    if (typeof field === 'string') return field.replace(/<br\s*\/?>/gi, ' ');

    if (typeof field === 'object' && !Array.isArray(field)) {
        const values = Object.values(field);
        if (values.length > 0 && Array.isArray(values[0])) {
            return values[0][0].replace(/<br\s*\/?>/gi, ' ');
        }
    }

    if (Array.isArray(field) && field.length > 0) {
        const val = field[0]['@value'] || field[0].value || field[0];
        if (typeof val === 'string') return val.replace(/<br\s*\/?>/gi, ' ');
        if (typeof val === 'object') return extractIIIFValue(val);
    }

    return '';
}

const metadata = {};
(manifestData.metadata || []).forEach(item => {
    const label = extractIIIFValue(item.label);
    const value = extractIIIFValue(item.value);

    if (label && value) {
        const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        metadata[key] = value.replace(/&amp;/g, '&');
    }
});

console.log("Metadata Keys:", Object.keys(metadata));
console.log("Type Value:", metadata.type);
console.log("Format Value:", metadata.format);

const type = metadata.type || metadata.type_de_document || metadata.format || "Non spécifié";
console.log("Final Type:", type);
