const reportsRepository = require('./reports.repository');

const isValidDate = (value) => {
  if (value === undefined || value === null || value === '') {
    return true;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const getReports = async (auth, filters = {}) => {
  if (!auth || auth.type !== 'tenant') {
    const error = new Error('Tenant authentication is required');
    error.statusCode = 403;
    throw error;
  }

  if (!auth.tenantPool) {
    const error = new Error('Tenant database connection is unavailable');
    error.statusCode = 500;
    throw error;
  }

  const { startDate, endDate } = filters;

if (!isValidDate(startDate) || !isValidDate(endDate)) {
  const error = new Error('Dates must use YYYY-MM-DD format and be valid calendar dates');
  error.statusCode = 400;
  error.code = 'INVALID_DATE';
  throw error;
}

if (startDate && endDate && startDate > endDate) {
  const error = new Error('startDate cannot be later than endDate');
  error.statusCode = 400;
  error.code = 'INVALID_DATE_RANGE';
  throw error;
}

  const summary = await reportsRepository.getSummary(auth.tenantPool, {
    startDate: startDate || null,
    endDate: endDate || null,
    recordScope: filters.recordScope || 'own',
    scopeUserId: filters.scopeUserId || auth.userId,
  });

  return {
    generatedAt: new Date().toISOString(),
    filters: {
      startDate: startDate || null,
      endDate: endDate || null,
    },
    summary,
  };
};

module.exports = {
  getReports,
};
