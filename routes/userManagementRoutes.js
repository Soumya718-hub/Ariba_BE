const express = require("express");
const router = express.Router();

const {
 addRoleToEmployee,
  editEmployeeRole,
  toggleEmployeeStatus,
  removeEmployeeFromRoles,
  getAllRoles,
  addClient,
  editClient,
  deleteClient,
  getAllClients,
  getAllCustomers 
} = require("../controllers/userManagement");

const { verifyToken, authorizeRoles  } = require("../middleware/authMiddleware");

// All routes require authentication
router.use(verifyToken);


// Role management routes
router.post("/roles/add",authorizeRoles("SUPERADMIN"), addRoleToEmployee);
/**
 * @swagger
 * /userMangement/roles/add:
 *   post:
 *     summary: Assign role to an employee
 *     description: |
 *       Assigns a role to an employee.  
 *       This API verifies whether the employee exists in the **master.emp** table and ensures
 *       that the employee does not already have a role assigned before creating a new role entry.
 *
 *       Only **SUPERADMIN** users are authorized to assign roles.
 *
 *     tags:
 *       - Role Management
 *
 *     security:
 *       - bearerAuth: []
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - emp_id
 *               - role_name
 *             properties:
 *               emp_id:
 *                 type: string
 *                 description: Employee ID from master.emp table
 *                 example: EMP001
 *
 *               role_name:
 *                 type: string
 *                 description: Role to assign to the employee
 *                 example: ADMIN
 *
 *     responses:
 *       201:
 *         description: Role assigned successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Role assigned successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     role_id:
 *                       type: integer
 *                       example: 10
 *
 *                     emp_id:
 *                       type: string
 *                       example: EMP001
 *
 *                     emp_name:
 *                       type: string
 *                       example: John Doe
 *
 *                     role_name:
 *                       type: string
 *                       example: ADMIN
 *
 *                     active_status:
 *                       type: integer
 *                       example: 1
 *
 *       400:
 *         description: Employee ID or role name missing OR employee already has a role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee ID and role name are required
 *
 *       404:
 *         description: Employee not found in master database
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee not found in master database
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while assigning role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Server error
 *
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */
router.put("/roles/edit/:emp_id",authorizeRoles("SUPERADMIN"), editEmployeeRole);
/**
 * @swagger
 * /userMangement/roles/edit/{emp_id}:
 *   put:
 *     summary: Edit employee role
 *     description: |
 *       Updates the role assigned to an employee.
 *       This API checks whether the employee already has a role assigned and ensures
 *       the new role is different from the current role before updating it.
 *
 *       Only **SUPERADMIN** users are authorized to update employee roles.
 *
 *     tags:
 *       - Role Management
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: emp_id
 *         required: true
 *         schema:
 *           type: string
 *         description: Employee ID whose role needs to be updated
 *         example: EMP001
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - role_name
 *             properties:
 *               role_name:
 *                 type: string
 *                 description: New role to assign to the employee
 *                 example: ADMIN
 *
 *     responses:
 *       200:
 *         description: Role updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Role updated successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     emp_id:
 *                       type: string
 *                       example: EMP001
 *
 *                     old_role:
 *                       type: string
 *                       example: USER
 *
 *                     new_role:
 *                       type: string
 *                       example: ADMIN
 *
 *                     active_status:
 *                       type: integer
 *                       example: 1
 *
 *       400:
 *         description: Employee ID or role name missing OR same role assigned
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee ID and role name are required
 *
 *       404:
 *         description: Employee role not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee role not found
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while updating role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Server error
 *
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */
router.put("/roles/toggle-status/:emp_id",authorizeRoles("SUPERADMIN"), toggleEmployeeStatus);
/**
 * @swagger
 * /userMangement/roles/toggle-status/{emp_id}:
 *   put:
 *     summary: Toggle employee role active status
 *     description: |
 *       Activates or deactivates an employee role by toggling the **active_status**.
 *       If the current status is **1 (active)** it will be changed to **0 (inactive)**,
 *       and if it is **0 (inactive)** it will be changed to **1 (active)**.
 *
 *       Only **SUPERADMIN** users are authorized to change employee role status.
 *
 *     tags:
 *       - Role Management
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: emp_id
 *         required: true
 *         schema:
 *           type: string
 *         description: Employee ID whose status should be toggled
 *         example: EMP001
 *
 *     responses:
 *       200:
 *         description: Employee status toggled successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Employee activated successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     emp_id:
 *                       type: string
 *                       example: EMP001
 *
 *                     emp_name:
 *                       type: string
 *                       example: John Doe
 *
 *                     role_name:
 *                       type: string
 *                       example: ADMIN
 *
 *                     previous_status:
 *                       type: integer
 *                       example: 0
 *
 *                     current_status:
 *                       type: integer
 *                       example: 1
 *
 *       400:
 *         description: Employee ID missing
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee ID is required
 *
 *       404:
 *         description: Employee role not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee role not found
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while toggling employee status
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Server error
 *
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */
router.delete("/roles/remove/:emp_id",authorizeRoles("SUPERADMIN"),  removeEmployeeFromRoles);
/**
 * @swagger
 * /userMangement/roles/remove/{emp_id}:
 *   delete:
 *     summary: Remove employee from roles
 *     description: |
 *       Removes an employee from the **roles table**.
 *       This API checks whether the employee has an assigned role and deletes the role record.
 *       
 *       Only **SUPERADMIN** users are authorized to remove employee roles.
 *
 *     tags:
 *       - Role Management
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: emp_id
 *         required: true
 *         schema:
 *           type: string
 *         description: Employee ID whose role should be removed
 *         example: EMP001
 *
 *     responses:
 *       200:
 *         description: Employee removed from roles successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Employee removed from roles successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     emp_id:
 *                       type: string
 *                       example: EMP001
 *
 *                     emp_name:
 *                       type: string
 *                       example: John Doe
 *
 *       400:
 *         description: Employee ID missing
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee ID is required
 *
 *       404:
 *         description: Employee role not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Employee role not found
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while removing employee role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Server error
 *
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */
router.get("/roles",authorizeRoles("SUPERADMIN"),  getAllRoles);
/**
 * @swagger
 * /userMangement/roles:
 *   get:
 *     summary: Get all employee roles
 *     description: |
 *       Retrieves all roles from the **roles table** including employee details,
 *       role name, status, and timestamps.
 *
 *       Only **SUPERADMIN** users are authorized to access this endpoint.
 *
 *     tags:
 *       - Role Management
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Roles retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Roles retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 5
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       role_id:
 *                         type: integer
 *                         example: 1
 *
 *                       emp_id:
 *                         type: string
 *                         example: EMP001
 *
 *                       emp_name:
 *                         type: string
 *                         example: John Doe
 *
 *                       role_name:
 *                         type: string
 *                         example: ADMIN
 *
 *                       active_status:
 *                         type: integer
 *                         example: 1
 *
 *                       created_at:
 *                         type: string
 *                         example: "2026-03-10 11:25:30"
 *
 *                       updated_at:
 *                         type: string
 *                         example: "2026-03-12 09:15:10"
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while retrieving roles
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *
 *                 message:
 *                   type: string
 *                   example: Server error
 *
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */

router.post("/client", authorizeRoles("SUPERADMIN"), addClient);
router.put("/clients/:clientId",authorizeRoles("SUPERADMIN"),  editClient);
router.delete("/clients/:clientId",authorizeRoles("SUPERADMIN"), deleteClient);
router.get("/clients", authorizeRoles("SUPERADMIN"), getAllClients);

//get all customer from ahana_pilot

router.get("/getAllCustomer", getAllCustomers )


module.exports = router;

