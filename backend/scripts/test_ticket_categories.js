/**
 * backend/scripts/test_ticket_categories.js
 *
 * Automated verification test suite for Phase 3:
 * Ticket Categories & Sub-Categories (Master DB).
 */

require('dotenv').config();
const masterDb = require('../src/infrastructure/masterDb');
const ticketCategoriesService = require('../src/modules/platform/ticket-categories/ticketCategories.service');
const departmentsService = require('../src/modules/platform/departments/departments.service');

const mockAuth = {
  platform_user_id: '00000000-0000-0000-0000-000000000001',
  user_id: '00000000-0000-0000-0000-000000000001',
  email: 'superadmin@unifiedcrm.internal',
  panel: 'super_admin',
  role: 'super_admin',
};

async function runTests() {
  console.log('====================================================');
  console.log('PHASE 3 VERIFICATION: TICKET CATEGORIES & SUB-CATEGORIES');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✓ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${message}`);
      failed++;
    }
  }

  // Setup: Find or create two test departments
  let deptA, deptB;
  try {
    const existingDepts = await departmentsService.getAllDepartments(true);
    deptA = existingDepts.find((d) => d.department_code === 'tech_test');
    if (!deptA) {
      deptA = await departmentsService.createDepartment(mockAuth, {
        department_name: 'Technical Test Dept',
        department_code: 'tech_test',
        description: 'Test Department A',
        is_active: true,
      });
    }

    deptB = existingDepts.find((d) => d.department_code === 'billing_test');
    if (!deptB) {
      deptB = await departmentsService.createDepartment(mockAuth, {
        department_name: 'Billing Test Dept',
        department_code: 'billing_test',
        description: 'Test Department B',
        is_active: true,
      });
    }

    console.log(`Using Dept A: "${deptA.department_name}" (${deptA.department_id})`);
    console.log(`Using Dept B: "${deptB.department_name}" (${deptB.department_id})\n`);
  } catch (err) {
    console.error('Setup failed:', err);
    process.exit(1);
  }

  let parentCatA, parentCatB, childCatA;

  // ── TEST 1: Create top-level Category ──────────────────────────────────────
  console.log('[Test 1] Create Top-Level Category in Dept A');
  try {
    parentCatA = await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptA.department_id,
      category_name: 'API Issue',
      category_code: 'api_issue',
      description: 'API integration and endpoint failures',
      default_priority: 'high',
      is_active: true,
      sort_order: 10,
    });
    assert(parentCatA.category_name === 'API Issue', 'Category created with correct name');
    assert(parentCatA.category_code === 'api_issue', 'Category created with normalized code');
    assert(parentCatA.parent_category_id === null, 'Top-level category has parent_category_id = null');
    assert(parentCatA.default_priority === 'high', 'Default priority set to high');
  } catch (err) {
    assert(false, `Create category threw error: ${err.message}`);
  }

  // ── TEST 2: Duplicate Category Code in Same Department ─────────────────────
  console.log('\n[Test 2] Duplicate Category Code in Same Department');
  try {
    await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptA.department_id,
      category_name: 'Another API Issue',
      category_code: 'api_issue', // Duplicate code
      description: 'Duplicate test',
    });
    assert(false, 'Should have rejected duplicate category_code');
  } catch (err) {
    assert(
      err.code === 'DUPLICATE_CATEGORY_CODE' || err.status === 409,
      `Correctly rejected duplicate code: ${err.message}`
    );
  }

  // ── TEST 3: Same Code in Different Department ──────────────────────────────
  console.log('\n[Test 3] Same Category Code in Different Department (Dept B)');
  try {
    parentCatB = await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptB.department_id,
      category_name: 'API Issue Billing',
      category_code: 'api_issue', // Same code, different department!
      description: 'Billing API issues',
      default_priority: 'medium',
      is_active: true,
    });
    assert(
      parentCatB.category_code === 'api_issue' && parentCatB.department_id === deptB.department_id,
      'Same code in different department is allowed'
    );
  } catch (err) {
    assert(false, `Should allow same code in different department: ${err.message}`);
  }

  // ── TEST 4: Create Valid Sub-Category ──────────────────────────────────────
  console.log('\n[Test 4] Create Sub-Category under Parent Category');
  try {
    childCatA = await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptA.department_id,
      parent_category_id: parentCatA.category_id,
      category_name: 'Authentication Failure',
      category_code: 'auth_failure',
      description: 'OAuth and token validation errors',
      default_priority: 'urgent',
      is_active: true,
      sort_order: 10,
    });
    assert(childCatA.category_name === 'Authentication Failure', 'Sub-category created');
    assert(childCatA.parent_category_id === parentCatA.category_id, 'Child points to parent');
    assert(childCatA.default_priority === 'urgent', 'Default priority set to urgent');
  } catch (err) {
    assert(false, `Create sub-category failed: ${err.message}`);
  }

  // ── TEST 5: Reject 3rd-Level Nesting (Strict 2-Level Limit) ────────────────
  console.log('\n[Test 5] Reject 3rd-Level Sub-Category');
  try {
    await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptA.department_id,
      parent_category_id: childCatA.category_id, // Trying to nest under a sub-category!
      category_name: 'Deep Nested Error',
      category_code: 'deep_nested_error',
    });
    assert(false, 'Should have rejected nesting beyond 2 levels');
  } catch (err) {
    assert(
      err.code === 'MAX_DEPTH_EXCEEDED' || err.status === 400,
      `Correctly rejected 3rd-level depth: ${err.message}`
    );
  }

  // ── TEST 6: Reject Cross-Department Sub-Category ───────────────────────────
  console.log('\n[Test 6] Reject Sub-Category with Parent from Different Department');
  try {
    await ticketCategoriesService.createCategory(mockAuth, {
      department_id: deptB.department_id, // Dept B
      parent_category_id: parentCatA.category_id, // Parent belongs to Dept A!
      category_name: 'Cross Dept Sub',
      category_code: 'cross_dept_sub',
    });
    assert(false, 'Should have rejected cross-department sub-category');
  } catch (err) {
    assert(
      err.code === 'DEPARTMENT_MISMATCH' || err.status === 400,
      `Correctly rejected department mismatch: ${err.message}`
    );
  }

  // ── TEST 7: Update Category Configuration ──────────────────────────────────
  console.log('\n[Test 7] Update Category Details');
  try {
    const updated = await ticketCategoriesService.updateCategory(mockAuth, parentCatA.category_id, {
      description: 'Updated API description with SLA hints',
      default_priority: 'urgent',
      sort_order: 5,
    });
    assert(updated.description === 'Updated API description with SLA hints', 'Description updated');
    assert(updated.default_priority === 'urgent', 'Priority updated to urgent');
    assert(updated.sort_order === 5, 'Sort order updated');
  } catch (err) {
    assert(false, `Update category failed: ${err.message}`);
  }

  // ── TEST 8: Deactivate Parent -> Cascade Deactivate Children ───────────────
  console.log('\n[Test 8] Deactivate Parent Category & Cascade to Children');
  try {
    const res = await ticketCategoriesService.updateCategoryStatus(mockAuth, parentCatA.category_id, false);
    assert(res.category.is_active === false, 'Parent category deactivated');
    assert(res.deactivated_children_count >= 1, `Children cascade deactivated (${res.deactivated_children_count})`);

    // Verify child status in DB
    const freshChild = await ticketCategoriesService.getCategoryById(childCatA.category_id);
    assert(freshChild.is_active === false, 'Child category is now inactive in database');
  } catch (err) {
    assert(false, `Deactivate parent failed: ${err.message}`);
  }

  // ── TEST 9: Prevent Activating Child while Parent is Inactive ──────────────
  console.log('\n[Test 9] Prevent Activating Sub-Category while Parent is Inactive');
  try {
    await ticketCategoriesService.updateCategoryStatus(mockAuth, childCatA.category_id, true);
    assert(false, 'Should not allow activating child under inactive parent');
  } catch (err) {
    assert(
      err.code === 'PARENT_INACTIVE' || err.status === 400,
      `Correctly prevented activating child under inactive parent: ${err.message}`
    );
  }

  // ── TEST 10: Reactivate Parent and Child ───────────────────────────────────
  console.log('\n[Test 10] Reactivate Parent Category and Sub-Category');
  try {
    await ticketCategoriesService.updateCategoryStatus(mockAuth, parentCatA.category_id, true);
    await ticketCategoriesService.updateCategoryStatus(mockAuth, childCatA.category_id, true);
    const parentActive = await ticketCategoriesService.getCategoryById(parentCatA.category_id);
    const childActive = await ticketCategoriesService.getCategoryById(childCatA.category_id);
    assert(parentActive.is_active === true, 'Parent reactivated');
    assert(childActive.is_active === true, 'Child reactivated');
  } catch (err) {
    assert(false, `Reactivation failed: ${err.message}`);
  }

  // ── TEST 11: Prevent Deleting Category with Children ───────────────────────
  console.log('\n[Test 11] Prevent Deleting Parent Category with Existing Children');
  try {
    await ticketCategoriesService.deleteCategory(mockAuth, parentCatA.category_id);
    assert(false, 'Should not allow deleting parent with active children');
  } catch (err) {
    assert(
      err.code === 'HAS_CHILDREN' || err.status === 400,
      `Correctly prevented deleting parent category: ${err.message}`
    );
  }

  // ── TEST 12: Delete Child Category, Then Delete Parent Category ────────────
  console.log('\n[Test 12] Clean Deletion of Child Category and Parent Category');
  try {
    await ticketCategoriesService.deleteCategory(mockAuth, childCatA.category_id);
    await ticketCategoriesService.deleteCategory(mockAuth, parentCatA.category_id);
    await ticketCategoriesService.deleteCategory(mockAuth, parentCatB.category_id);

    // Verify parent is deleted
    try {
      await ticketCategoriesService.getCategoryById(parentCatA.category_id);
      assert(false, 'Parent should no longer exist');
    } catch (e) {
      assert(e.code === 'CATEGORY_NOT_FOUND' || e.status === 404, 'Category deleted successfully');
    }
  } catch (err) {
    assert(false, `Deletion cleanup failed: ${err.message}`);
  }

  // ── Cleanup Test Departments ──────────────────────────────────────────────
  try {
    await masterDb.query(
      `DELETE FROM platform_departments WHERE department_code IN ('tech_test', 'billing_test')`
    );
  } catch (e) {
    // Ignore cleanup error
  }

  console.log('\n====================================================');
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Test suite failed:', err);
    process.exit(1);
  });
