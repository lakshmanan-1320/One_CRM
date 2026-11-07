const industryRepository = require('./industry.repository');
const catalogService = require('../catalog/catalog.service');
const catalogTypesService = require('../catalog/catalogTypes.service');
const ApiError = require('../../common/errors/ApiError');

// ── Education courses ───────────────────────────────────────────────────────
// Courses live in the Products & Services catalogue as products of the
// "Course" type. These endpoints are kept for older callers and read/write
// the catalogue (the old `courses` table is retired).

async function findCourseType(pool) {
  const types = await catalogTypesService.listTypes(pool);
  return types.find((t) => t.type_key === 'course') || null;
}

/** Catalogue product -> the shape the old courses API returned. */
function toCourse(item) {
  return {
    course_id: item.item_id,
    name: item.name,
    code: item.code,
    description: item.description,
    custom_fields: item.custom_fields || {},
    base_price: item.base_price,
    currency: item.currency,
    category_name: item.category_name || null,
    status: item.status,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

async function getCourses(pool, tenantId) {
  const type = await findCourseType(pool);
  if (!type) return [];
  const { items } = await catalogService.listItems(pool, { type_id: type.type_id, status: 'active', limit: 100, sort_by: 'name', sort_order: 'ASC' }, tenantId);
  return items.map(toCourse);
}

async function createCourse(pool, data) {
  const type = await findCourseType(pool);
  if (!type) {
    throw new ApiError(409, 'COURSE_TYPE_MISSING', 'Add a "Course" product type in Catalogue Settings first.');
  }
  const item = await catalogService.createItem(pool, {
    type_id: type.type_id,
    name: data.name,
    code: data.code || null,
    description: data.description || null,
    custom_fields: data.customFields || {},
  });
  return toCourse(item);
}

async function getApplications(auth) {
  const r = await industryRepository.findApplications(auth);
  return r.rows;
}

async function getCustomers(auth) {
  const r = await industryRepository.findCustomers(auth);
  return r.rows;
}

async function getKyc(auth) {
  const r = await industryRepository.findKyc(auth);
  return r.rows;
}

async function getLoans(auth) {
  const r = await industryRepository.findLoans(auth);
  return r.rows;
}

async function getVisits(auth) {
  const r = await industryRepository.findVisits(auth);
  return r.rows;
}

async function createVisit(auth, data) {
  const r = await industryRepository.createVisit(auth, data);
  return r.rows[0];
}

async function getOrders(auth) {
  const r = await industryRepository.findOrders(auth);
  return r.rows;
}

async function getTargets(auth) {
  const r = await industryRepository.findTargets(auth);
  return r.rows;
}

module.exports = {
  getCourses,
  createCourse,
  getApplications,
  getCustomers,
  getKyc,
  getLoans,
  getVisits,
  createVisit,
  getOrders,
  getTargets
};
