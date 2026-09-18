const industryRepository = require('./industry.repository');

async function getCourses(auth) {
  const r = await industryRepository.findCourses(auth);
  return r.rows;
}

async function createCourse(auth, data) {
  const r = await industryRepository.createCourse(auth, data);
  return r.rows[0];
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
