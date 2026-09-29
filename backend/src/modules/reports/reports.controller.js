const reportsService = require('./reports.service');

const getReports = async (req, res, next) => {
  try {
    const data = await reportsService.getReports(req.auth, {
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getReports,
};