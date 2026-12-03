const express = require('express');
const { z } = require('zod');
const industryController = require('./industry.controller');
const healthcareOphthalmologyController = require('./healthcareOphthalmology.controller');
const healthcareReferrals = require('./healthcareReferrals');
const healthcareAppointmentWhatsappController = require('./healthcareAppointmentWhatsapp.controller');
const healthcareOpticalWhatsappController = require('./healthcareOpticalWhatsapp.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const { createCourseSchema, createFieldVisitSchema, validate } = require('./industry.validation');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();
const patientFeature = requireFeature('hc_patient_management', { exact: true });
const patientRegistrationFeature = requireFeature('hc_patient_registration', { exact: true });
const departmentFeature = requireFeature('hc_department_management', { exact: true });
const doctorFeature = requireFeature('hc_doctor_management', { exact: true });
const appointmentFeature = requireFeature('hc_appointment_management', { exact: true });
const feedbackFeature = requireFeature('hc_feedback_complaints', { exact: true });
const healthcareSettingsPermission = requireTenantNavigationPermission('healthcare_crm', 'settings', 'view');

router.use(auth);

// Referral & Eye Camp Tracking (layered sub-module: routes → controller → service → repository)
router.use(healthcareReferrals.router);

router.get('/healthcare/appointments', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'view'), industryController.listHealthcareAppointments);
router.get('/healthcare/appointments/options', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'view'), industryController.getHealthcareAppointmentOptions);
router.get('/healthcare/appointments/slots', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'view'), industryController.getHealthcareAppointmentSlots);
router.get('/healthcare/appointments/whatsapp-reminder-config', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'view'), healthcareAppointmentWhatsappController.getConfig);
router.put('/healthcare/appointments/whatsapp-reminder-config', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'edit'), healthcareAppointmentWhatsappController.saveConfig);
router.post('/healthcare/appointments', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'create'), industryController.bookHealthcareAppointment);
router.put('/healthcare/appointments/:appointmentId', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'edit'), industryController.bookHealthcareAppointment);
router.patch('/healthcare/appointments/:appointmentId/status', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'edit'), industryController.updateHealthcareAppointmentStatus);
router.delete('/healthcare/appointments/:appointmentId', appointmentFeature, requireTenantNavigationPermission('healthcare_crm', 'appointments', 'delete'), industryController.deleteHealthcareAppointment);

router.get('/healthcare/feedback-complaints', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'view'), industryController.listHealthcareFeedbackComplaints);
router.get('/healthcare/feedback-complaints/options', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'view'), industryController.getHealthcareFeedbackOptions);
router.post('/healthcare/feedback-complaints', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'create'), industryController.saveHealthcareFeedbackComplaint);
router.put('/healthcare/feedback-complaints/:recordId', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'edit'), industryController.saveHealthcareFeedbackComplaint);
router.patch('/healthcare/feedback-complaints/:recordId/status', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'edit'), industryController.setHealthcareFeedbackComplaintActive);
router.delete('/healthcare/feedback-complaints/:recordId', feedbackFeature, requireTenantNavigationPermission('healthcare_crm', 'feedback', 'delete'), industryController.deleteHealthcareFeedbackComplaint);

// Healthcare patient registry
router.get('/healthcare/patients', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'view'), industryController.listPatients);
router.get('/healthcare/patients/:patientId/timeline', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'view'), industryController.getPatientTimeline);
router.get('/healthcare/patient-people', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'view'), industryController.listPatientPeople);
router.post('/healthcare/patients', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'create'), industryController.createPatient);
router.put('/healthcare/patients/:patientId', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'edit'), industryController.updatePatient);
router.patch('/healthcare/patients/:patientId/status', patientFeature, patientRegistrationFeature, requireTenantNavigationPermission('healthcare_crm', 'patient-registration', 'edit'), industryController.setPatientStatus);

// Healthcare departments
router.get('/healthcare/departments', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'view'), industryController.listDepartments);
router.get('/healthcare/departments/categories', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'view'), industryController.listDepartmentCategoryOptions);
router.get('/healthcare/departments/doctors', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'view'), industryController.listDepartmentDoctors);
router.post('/healthcare/departments', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'create'), industryController.createDepartment);
router.put('/healthcare/departments/:departmentId', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'edit'), industryController.updateDepartment);
router.patch('/healthcare/departments/:departmentId/status', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'departments', 'edit'), industryController.setDepartmentStatus);

// Healthcare Settings > Master Data > Department Category
router.get('/healthcare/master-data/department-categories', departmentFeature, healthcareSettingsPermission, industryController.listHealthcareDepartmentCategories);
router.get('/healthcare/master-data/departments', departmentFeature, healthcareSettingsPermission, industryController.listHealthcareMasterDepartments);
router.get('/healthcare/master-data/doctors', departmentFeature, healthcareSettingsPermission, industryController.listDepartmentDoctors);
router.post('/healthcare/master-data/departments', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'settings', 'create'), industryController.addHealthcareMasterDepartment);
router.put('/healthcare/master-data/departments/:departmentId', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'settings', 'edit'), industryController.updateHealthcareMasterDepartment);
router.patch('/healthcare/master-data/departments/:departmentId/status', departmentFeature, requireTenantNavigationPermission('healthcare_crm', 'settings', 'edit'), industryController.setDepartmentStatus);

// Healthcare doctor directory
const doctorMenuPermission = (submenu, action) => requireTenantNavigationPermission('healthcare_crm', submenu, action);
const doctorSharedView = requireTenantNavigationPermission('healthcare_crm', 'doctor-registration', 'view');
router.get('/healthcare/doctors', doctorFeature, doctorSharedView, industryController.listDoctors);
router.get('/healthcare/doctors/departments', doctorFeature, doctorSharedView, industryController.listDoctorDepartmentOptions);
router.get('/healthcare/doctors/performance', doctorFeature, doctorMenuPermission('performance', 'view'), industryController.getDoctorPerformance);
router.get('/healthcare/doctors/reports', doctorFeature, doctorMenuPermission('reports', 'view'), industryController.getDoctorReport);
router.get('/healthcare/doctors/appointment-options', doctorFeature, doctorMenuPermission('doctor-registration', 'view'), industryController.getDoctorAppointmentOptions);
router.post('/healthcare/doctors/appointments', doctorFeature, doctorMenuPermission('doctor-registration', 'create'), industryController.createHealthcareAppointment);
router.get('/healthcare/doctors/:doctorId/account-options', doctorFeature, requirePanel('client_admin'), requireTenantNavigationPermission('users', 'add-users', 'view'), industryController.listDoctorAccountOptions);
router.put('/healthcare/doctors/:doctorId/account', doctorFeature, requirePanel('client_admin'), requireTenantNavigationPermission('users', 'add-users', 'edit'), validate(z.object({ userId: z.string().uuid().nullable() })), industryController.linkDoctorUserAccount);
router.get('/healthcare/doctors/availability', doctorFeature, doctorMenuPermission('availability', 'view'), industryController.listDoctorAvailability);
router.post('/healthcare/doctors/availability', doctorFeature, doctorMenuPermission('availability', 'create'), industryController.createDoctorAvailability);
router.delete('/healthcare/doctors/availability/:availabilityId', doctorFeature, doctorMenuPermission('availability', 'delete'), industryController.deleteDoctorAvailability);
router.get('/healthcare/doctors/leaves', doctorFeature, doctorMenuPermission('leave-management', 'view'), industryController.listDoctorLeaves);
router.post('/healthcare/doctors/leaves', doctorFeature, doctorMenuPermission('leave-management', 'create'), industryController.createDoctorLeave);
router.patch('/healthcare/doctors/leaves/:leaveId/review', doctorFeature, doctorMenuPermission('leave-management', 'edit'), industryController.reviewDoctorLeave);
router.get('/healthcare/doctors/:doctorId/profile', doctorFeature, doctorMenuPermission('doctor-registration', 'view'), industryController.getDoctorProfile);
router.get('/healthcare/doctors/:doctorId/appointment-analytics', doctorFeature, doctorMenuPermission('doctor-registration', 'view'), industryController.getDoctorAppointmentAnalytics);
router.get('/healthcare/doctors/:doctorId/roster', doctorFeature, doctorMenuPermission('roster-management', 'view'), industryController.getDoctorRoster);
router.put('/healthcare/doctors/:doctorId/roster', doctorFeature, doctorMenuPermission('roster-management', 'edit'), industryController.saveDoctorRoster);
router.post('/healthcare/doctors', doctorFeature, doctorMenuPermission('doctor-registration', 'create'), industryController.createDoctor);
router.put('/healthcare/doctors/:doctorId', doctorFeature, doctorMenuPermission('doctor-registration', 'edit'), industryController.updateDoctor);
router.patch('/healthcare/doctors/:doctorId/status', doctorFeature, doctorMenuPermission('doctor-registration', 'edit'), industryController.setDoctorStatus);

// Ophthalmology records are kept in the tenant database and each feature has
// its own module entitlement and Healthcare submenu permission.
for (const feature of healthcareOphthalmologyController.OPHTHALMOLOGY_FEATURES) {
  const featureEnabled = requireFeature(feature.code, { exact: true });
  const featureSubmenu = `ophthalmology-${feature.key}`;
  const canView = requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'view');
  if (feature.key === 'optical-prescription') {
    router.get('/healthcare/ophthalmology/optical-prescription/ready-alert-config', featureEnabled, canView, healthcareOpticalWhatsappController.getConfig);
    router.put('/healthcare/ophthalmology/optical-prescription/ready-alert-config', featureEnabled, requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'edit'), healthcareOpticalWhatsappController.saveConfig);
  }
  if (feature.key === 'surgery-planning') {
    router.get('/healthcare/ophthalmology/surgery-planning/review-reminder-config', featureEnabled, canView, healthcareOphthalmologyController.getSurgeryReviewReminderConfig);
    router.put('/healthcare/ophthalmology/surgery-planning/review-reminder-config', featureEnabled, requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'edit'), healthcareOphthalmologyController.saveSurgeryReviewReminderConfig);
  }
  if (feature.key === 'reports') {
    router.get(`/healthcare/ophthalmology/${feature.key}`, featureEnabled, canView, healthcareOphthalmologyController.getReports);
    continue;
  }
  router.get(`/healthcare/ophthalmology/${feature.key}/options`, featureEnabled, canView, healthcareOphthalmologyController.listOptions);
  router.get(`/healthcare/ophthalmology/${feature.key}`, featureEnabled, canView, (req, res, next) => healthcareOphthalmologyController.listRecords(req, res, next, feature));
  router.post(`/healthcare/ophthalmology/${feature.key}`, featureEnabled, requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'create'), (req, res, next) => healthcareOphthalmologyController.createRecord(req, res, next, feature));
  router.put(`/healthcare/ophthalmology/${feature.key}/:recordId`, featureEnabled, requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'edit'), (req, res, next) => healthcareOphthalmologyController.updateRecord(req, res, next, feature));
  router.patch(`/healthcare/ophthalmology/${feature.key}/:recordId/active`, featureEnabled, requireTenantNavigationPermission('healthcare_crm', featureSubmenu, 'edit'), (req, res, next) => healthcareOphthalmologyController.setRecordActive(req, res, next, feature));
}


// Education
router.get('/education/courses', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getCourses);
router.post('/education/courses', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'create'), validate(createCourseSchema), industryController.createCourse);
router.get('/education/applications', requireFeature('education'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getApplications);

// Banking
router.get('/banking/customers', requireFeature('banking'), requireTenantNavigationPermission('industry', 'customers', 'view'), industryController.getCustomers);
router.get('/banking/kyc', requireFeature('banking'), requireTenantNavigationPermission('industry', 'kyc', 'view'), industryController.getKyc);
router.get('/banking/loans', requireFeature('banking'), requireTenantNavigationPermission('industry', 'loans', 'view'), industryController.getLoans);

// Field Sales
router.get('/field-sales/visits', requireFeature('field_sales'), requireFeature('field_sales_visits', { exact: true }), requireTenantNavigationPermission('field_sales', 'visits-check-in', 'view'), industryController.getVisits);
router.post('/field-sales/visits', requireFeature('field_sales'), requireFeature('field_sales_visits', { exact: true }), requireTenantNavigationPermission('field_sales', 'visits-check-in', 'create'), validate(createFieldVisitSchema), industryController.createVisit);
router.get('/field-sales/orders', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'view'), industryController.getOrders);
router.get('/field-sales/targets', requireFeature('field_sales'), requireTenantNavigationPermission('field_sales', ['field-activities', 'visit-tracking'], 'view'), industryController.getTargets);

module.exports = router;
