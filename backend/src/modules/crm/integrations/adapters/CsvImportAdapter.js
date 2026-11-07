/**
 * backend/src/modules/crm/integrations/adapters/CsvImportAdapter.js
 *
 * Provider adapter for CSV Lead Import.
 */

const BaseAdapter = require('./BaseAdapter');

class CsvImportAdapter extends BaseAdapter {
  constructor(definition) {
    super(definition);
  }

  async verify(req) {
    return { valid: true };
  }

  async normalizeRow(row, fieldMapping = {}) {
    const raw = typeof row === 'object' && row !== null ? row : {};
    const mapped = {};
    for (const [sourceKey, targetKey] of Object.entries(fieldMapping)) {
      if (raw[sourceKey] !== undefined) {
        mapped[targetKey] = raw[sourceKey];
      }
    }
    return { ...raw, ...mapped };
  }
}

module.exports = CsvImportAdapter;
