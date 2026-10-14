const commonRepository = require('./common.repository');
const leadsRepository = require('./leads.repository');
const contactsRepository = require('./contacts.repository');
const accountsRepository = require('./accounts.repository');
const dealsRepository = require('./deals.repository');
const tasksRepository = require('./tasks.repository');
const activitiesRepository = require('./activities.repository');
const callsRepository = require('./calls.repository');
const taskCategoriesRepository = require('./taskCategories.repository');
const followUpsRepository = require('./followUps.repository');
const notesRepository = require('./notes.repository');
const teamRepository = require('./team.repository');

module.exports = {
  ...commonRepository,
  ...leadsRepository,
  ...contactsRepository,
  ...accountsRepository,
  ...dealsRepository,
  ...tasksRepository,
  ...activitiesRepository,
  ...callsRepository,
  ...taskCategoriesRepository,
  ...followUpsRepository,
  ...notesRepository,
  ...teamRepository
};
