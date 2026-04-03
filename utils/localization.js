const getLocalizedText = (field, locale = 'en') => {
    if (!field) return "";
    if (typeof field === 'string') return field;
    
    // Handle Mongoose Map
    if (field.get) {
        // Try requested locale, then English, then first available value
        return field.get(locale) || field.get('en') || Array.from(field.values())[0] || "";
    }
    
    // Handle Plain Object
    // Try requested locale, then English, then first available value
    return field[locale] || field['en'] || Object.values(field)[0] || "";
};

module.exports = { getLocalizedText };
