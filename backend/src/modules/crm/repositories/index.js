const commonRepository = require('./common.repository');
const leadsRepository = require('./leads.repository');
const contactsRepository = require('./contacts.repository');
const accountsRepository = require('./accounts.repository');
const dealsRepository = require('./deals.repository');
const tasksRepository = require('./tasks.repository');
const activitiesRepository = require('./activities.repository');
const teamRepository = require('./team.repository');

module.exports = {
  ...commonRepository,
  ...leadsRepository,
  ...contactsRepository,
  ...accountsRepository,
  ...dealsRepository,
  ...tasksRepository,
  ...activitiesRepository,
  ...teamRepository
};
