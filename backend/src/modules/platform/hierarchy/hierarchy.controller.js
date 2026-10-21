/**
 * backend/src/modules/platform/hierarchy/hierarchy.controller.js
 */

const hierarchyService = require('./hierarchy.service');

async function getHierarchyTree(req, res, next) {
  try {
    const tree = await hierarchyService.getHierarchyTree();
    res.json({
      success: true,
      data: tree,
    });
  } catch (err) {
    next(err);
  }
}

async function getEscalationChain(req, res, next) {
  try {
    const { userId } = req.params;
    const chain = await hierarchyService.getEscalationChain(userId);
    res.json({
      success: true,
      data: chain,
    });
  } catch (err) {
    next(err);
  }
}

async function getSubordinates(req, res, next) {
  try {
    const { userId } = req.params;
    const subordinateIds = await hierarchyService.getSubordinateUserIds(userId);
    res.json({
      success: true,
      data: subordinateIds,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Quick action to update a user's reporting manager directly from the Org Chart.
 */
async function updateUserReportsTo(req, res, next) {
  try {
    const { userId } = req.params;
    const { reports_to_id } = req.body;

    const updated = await hierarchyService.updateReportsTo(req.auth, userId, reports_to_id);

    res.json({
      success: true,
      message: 'Reporting manager updated successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getHierarchyTree,
  getEscalationChain,
  getSubordinates,
  updateUserReportsTo,
};
