const express = require("express");
const router = express.Router();

const {
   getAllClients, 
   getAllEmployees,
  getLatestCaseDetails,
  getCaseHistory,
  getLoggedCalls,
  createCase,
  updateCase,
  transferCase,
  bulkTransferCases,
  getAllCallTypes,
  getAllCallModes,
  getAllAribaEmp
} = require("../controllers/caseController");

const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");



// All routes require authentication
router.use(verifyToken);

// Main Add Entry API (Save Button)
router.post("/create", createCase);

/**
 * @swagger
 * /cases/create:
 *   post:
 *     tags: [Cases]
 *     summary: Create New Case
 *     description: |
 *       Creates a new case and inserts the initial call log entry.
 *       - Generates Case ID automatically based on client short name.
 *       - Inserts record into `cases` table.
 *       - Inserts record into `calllogs` table.
 *       - Expiry date is calculated from FollowUpDate.
 *       - If forwardedTo is provided:
 *           • That user becomes the Current Owner.
 *           • Otherwise, logged-in user remains owner.
 *       - If CallType = **PO**, then **poSubtype is mandatory**.
 *       - Uses database transaction (rollback on failure).
 *       - Requires JWT authentication.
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
 *               - clientId
 *               - name
 *               - callType
 *               - callMode
 *               - priority
 *               - status
 *             properties:
 *
 *               clientId:
 *                 type: integer
 *                 example: 1
 *
 *               name:
 *                 type: string
 *                 description: Buyer or Supplier Name
 *                 example: ABC Buyer Pvt Ltd
 *
 *               callType:
 *                 type: string
 *                 description: Type of case
 *                 example: Issue
 *
 *               poSubtype:
 *                 type: string
 *                 description: Required only when CallType is PO
 *                 example: PO Creation Issue
 *
 *               callMode:
 *                 type: string
 *                 example: Call
 *
 *               priority:
 *                 type: string
 *                 example: High
 *
 *               forwardedTo:
 *                 type: string
 *                 nullable: true
 *                 description: Employee ID to forward the case
 *                 example: EMP002
 *
 *               status:
 *                 type: string
 *                 example: Open
 *
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-02-25
 *
 *               remarksBuyer:
 *                 type: string
 *                 example: Buyer unable to submit invoice
 *
 *               remarksInternal:
 *                 type: string
 *                 example: Investigating system logs
 *
 *     responses:
 *       201:
 *         description: Case created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Case created and forwarded to user EMP002
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Feb-001
 *
 *                     logId:
 *                       type: integer
 *                       example: 45
 *
 *                     createdBy:
 *                       type: string
 *                       example: EMP001
 *
 *                     forwardedTo:
 *                       type: string
 *                       nullable: true
 *                       example: EMP002
 *
 *                     currentOwner:
 *                       type: string
 *                       example: EMP002
 *
 *                     status:
 *                       type: string
 *                       example: Open
 *
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             examples:
 *               missingFields:
 *                 value:
 *                   success: false
 *                   message: Required fields are missing
 *               invalidClient:
 *                 value:
 *                   success: false
 *                   message: Invalid client ID
 *               poSubtypeMissing:
 *                 value:
 *                   success: false
 *                   message: PO subtype is required when CallType is PO
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error
 *               error: Database error
 */

router.put("/update", updateCase);

/**
 * @swagger
 * /cases/update:
 *   put:
 *     tags: [Cases]
 *     summary: Update Existing Case
 *     description: |
 *       Updates an existing case by inserting a new call log entry.
 *       
 *       - Case ID is mandatory.
 *       - Validates user permission before update.
 *       - Inserts a new record into `calllogs` table (case history is maintained).
 *       - Updates latest values in `cases` table.
 *       - If forwardedTo is changed:
 *           • New user becomes Current Owner.
 *           • Previous user loses edit access.
 *       - If CallType = **PO**, then **poSubtype is mandatory**.
 *       - Cases with status **Resolved, Closed, or Archived cannot be updated**.
 *       - Uses database transaction (rollback on failure).
 *       - Requires JWT authentication.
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
 *               - caseId
 *             properties:
 *
 *               caseId:
 *                 type: string
 *                 description: Unique Case ID
 *                 example: ABC-2026-Feb-001
 *
 *               name:
 *                 type: string
 *                 description: Buyer or Supplier Name
 *                 example: ABC Buyer Pvt Ltd
 *
 *               callType:
 *                 type: string
 *                 example: Issue
 *
 *               poSubtype:
 *                 type: string
 *                 description: Required only when CallType is PO
 *                 example: PO Creation Issue
 *
 *               callMode:
 *                 type: string
 *                 example: Email
 *
 *               priority:
 *                 type: string
 *                 example: Medium
 *
 *               forwardedTo:
 *                 type: string
 *                 nullable: true
 *                 description: Employee ID to forward the case
 *                 example: EMP003
 *
 *               status:
 *                 type: string
 *                 example: Follow-up
 *
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-02-28
 *
 *               remarksBuyer:
 *                 type: string
 *                 example: Buyer provided additional screenshots
 *
 *               remarksInternal:
 *                 type: string
 *                 example: Escalated to technical team
 *
 *     responses:
 *       200:
 *         description: Case updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Case forwarded to user EMP003. You no longer have edit access.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Feb-001
 *
 *                     logId:
 *                       type: integer
 *                       example: 52
 *
 *                     updatedBy:
 *                       type: string
 *                       example: EMP001
 *
 *                     forwardedTo:
 *                       type: string
 *                       nullable: true
 *                       example: EMP003
 *
 *                     status:
 *                       type: string
 *                       example: Follow-up
 *
 *                     nextEditableBy:
 *                       type: string
 *                       example: EMP003
 *
 *                     permissionMessage:
 *                       type: string
 *                       example: This case is now owned by user EMP003. Only they can edit it further.
 *
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             examples:
 *               caseIdMissing:
 *                 value:
 *                   success: false
 *                   message: Case ID is required for update
 *
 *               poSubtypeMissing:
 *                 value:
 *                   success: false
 *                   message: PO subtype is required when CallType is PO
 *
 *               caseClosed:
 *                 value:
 *                   success: false
 *                   message: Cannot update case because it is already Closed
 *
 *       403:
 *         description: User does not have permission to update this case
 *
 *       404:
 *         description: Case not found
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error
 *               error: Database error
 */
// Transfer case route
router.post("/transfer",transferCase );

/**
 * @swagger
 * /cases/transfer:
 *   post:
 *     tags: [Cases]
 *     summary: Transfer Case to Another Employee
 *     description: |
 *       Transfers ownership of a case to another active employee.
 *
 *       - Case ID and `transferToEmpId` are mandatory.
 *       - Validates logged-in user's permission before transfer.
 *       - Validates that the target employee exists and is active (`status = 1`).
 *       - Inserts a new record into `calllogs` table to maintain case history.
 *       - Copies latest case details from previous call log entry.
 *       - Updates `cases` table with new **Current Owner**.
 *       - Uses database transaction (rollback on failure).
 *       - Requires JWT authentication.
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
 *               - caseId
 *               - transferToEmpId
 *             properties:
 *
 *               caseId:
 *                 type: string
 *                 description: Unique Case ID
 *                 example: ABC-2026-Feb-001
 *
 *               transferToEmpId:
 *                 type: string
 *                 description: Employee ID to whom the case will be transferred
 *                 example: EMP004
 *
 *     responses:
 *       200:
 *         description: Case transferred successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Case transferred successfully to John Doe
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Feb-001
 *
 *                     logId:
 *                       type: integer
 *                       example: 63
 *
 *                     transferredBy:
 *                       type: string
 *                       example: EMP001
 *
 *                     transferredTo:
 *                       type: string
 *                       example: EMP004
 *
 *                     transferredToName:
 *                       type: string
 *                       example: John Doe
 *
 *                     newOwner:
 *                       type: string
 *                       description: New current owner of the case
 *                       example: EMP004
 *
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             examples:
 *               missingFields:
 *                 value:
 *                   success: false
 *                   message: Case ID and Transfer To Employee ID are required
 *
 *               invalidEmployee:
 *                 value:
 *                   success: false
 *                   message: Invalid or inactive employee ID
 *
 *       403:
 *         description: User does not have permission to transfer this case
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: You do not have permission to transfer this case
 *
 *       404:
 *         description: Case not found
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Case not found
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while transferring case
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error while transferring case
 *               error: Database connection failed
 */
router.post("/Super-admin/Bulktransfer",authorizeRoles("SUPERADMIN"),bulkTransferCases);

/**
 * @swagger
 * /cases/Super-admin/Bulktransfer:
 *   post:
 *     tags: [Cases]
 *     summary: Bulk Transfer Cases (Super Admin)
 *     description: |
 *       Transfers multiple cases to another active employee. This API is accessible **only to SUPERADMIN users**.
 *
 *       - `caseIds` must be a non-empty array.
 *       - `transferToEmpId` is mandatory.
 *       - Validates that the target employee exists and is active (`status = 1`).
 *       - For each case:
 *           • Retrieves latest case details.
 *           • If the case is already owned by the target employee, it will be **skipped**.
 *           • Otherwise inserts a new entry in `calllogs` table to maintain history.
 *           • Updates `cases` table with new **CurrentOwner**.
 *       - Uses database transaction (rollback on failure).
 *       - Returns detailed results including **successful, skipped, and failed transfers**.
 *       - Requires JWT authentication and **SUPERADMIN role**.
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
 *               - caseIds
 *               - transferToEmpId
 *             properties:
 *
 *               caseIds:
 *                 type: array
 *                 description: List of case IDs to transfer
 *                 items:
 *                   type: string
 *                 example:
 *                   - ABC-2026-Feb-001
 *                   - ABC-2026-Feb-002
 *                   - ABC-2026-Feb-003
 *
 *               transferToEmpId:
 *                 type: string
 *                 description: Employee ID who will become the new owner of all selected cases
 *                 example: EMP004
 *
 *     responses:
 *       200:
 *         description: Bulk transfer operation completed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: 2 cases transferred, 1 cases skipped (already owned by John Doe)
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     totalProcessed:
 *                       type: integer
 *                       example: 3
 *
 *                     successful:
 *                       type: integer
 *                       example: 2
 *
 *                     skipped:
 *                       type: integer
 *                       example: 1
 *
 *                     failed:
 *                       type: integer
 *                       example: 0
 *
 *                     transferredTo:
 *                       type: object
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP004
 *                         emp_name:
 *                           type: string
 *                           example: John Doe
 *
 *                     transferredBy:
 *                       type: object
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP001
 *                         emp_name:
 *                           type: string
 *                           example: Admin User
 *
 *                     details:
 *                       type: object
 *                       properties:
 *
 *                         successful:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               caseId:
 *                                 type: string
 *                                 example: ABC-2026-Feb-001
 *                               logId:
 *                                 type: integer
 *                                 example: 75
 *                               previousOwner:
 *                                 type: string
 *                                 example: EMP002
 *                               transferredTo:
 *                                 type: string
 *                                 example: EMP004
 *                               transferredToName:
 *                                 type: string
 *                                 example: John Doe
 *
 *                         skipped:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               caseId:
 *                                 type: string
 *                                 example: ABC-2026-Feb-002
 *                               currentOwner:
 *                                 type: string
 *                                 example: EMP004
 *                               reason:
 *                                 type: string
 *                                 example: Case already owned by John Doe
 *
 *                         failed:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               caseId:
 *                                 type: string
 *                                 example: ABC-2026-Feb-003
 *                               reason:
 *                                 type: string
 *                                 example: Case not found
 *
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             examples:
 *               missingCaseIds:
 *                 value:
 *                   success: false
 *                   message: Case IDs array is required and cannot be empty
 *
 *               missingEmployee:
 *                 value:
 *                   success: false
 *                   message: Transfer To Employee ID is required
 *
 *               invalidEmployee:
 *                 value:
 *                   success: false
 *                   message: Invalid or inactive employee ID
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       403:
 *         description: Forbidden (User does not have SUPERADMIN role)
 *
 *       500:
 *         description: Server error while bulk transferring cases
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error while bulk transferring cases
 *               error: Database connection failed
 */

// Get latest case details
router.get("/:caseId/latest", getLatestCaseDetails);
/**
 * @swagger
 * /cases/{caseId}/latest:
 *   get:
 *     tags: [Cases]
 *     summary: Get Latest Case Details
 *     description: |
 *       Retrieves the most recent call log entry for a specific case.
 *       - Returns the latest record from the `calllogs` table.
 *       - Includes client information and employee names.
 *       - Highlight status is calculated based on ExpiryDate:
 *           • warning → Expiry within 2 days  
 *           • overdue → Expired  
 *           • normal → Otherwise
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         description: Unique Case ID
 *         schema:
 *           type: string
 *         example: ABC-2026-Feb-001
 *
 *     responses:
 *       200:
 *         description: Latest case details fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 data:
 *                   type: object
 *                   description: Latest call log record with additional client and employee details
 *                   properties:
 *
 *                     CaseID:
 *                       type: string
 *                       example: ABC-2026-Feb-001
 *
 *                     ClientID:
 *                       type: string
 *                       example: CL001
 *
 *                     ClientName:
 *                       type: string
 *                       example: ABC Pvt Ltd
 *
 *                     ClientShortForm:
 *                       type: string
 *                       example: ABC
 *
 *                     BuyerSupplierName:
 *                       type: string
 *                       example: ABC Buyer Pvt Ltd
 *
 *                     CallType:
 *                       type: string
 *                       example: Issue
 *
 *                     CallMode:
 *                       type: string
 *                       example: Email
 *
 *                     Priority:
 *                       type: string
 *                       example: High
 *
 *                     Status:
 *                       type: string
 *                       example: Follow-up
 *
 *                     FollowUpDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-02-28
 *
 *                     ExpiryDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-07
 *
 *                     LogDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-02-25
 *
 *                     LogTimestamp:
 *                       type: string
 *                       format: date-time
 *                       example: 2026-02-25 10:09:42
 *
 *                     ModifiedBy:
 *                       type: string
 *                       example: EMP001
 *
 *                     ForwardedToUserID:
 *                       type: string
 *                       example: EMP004
 *
 *                     modified_by_name:
 *                       type: string
 *                       example: John Doe (EMP001)
 *
 *                     forwarded_to_name:
 *                       type: string
 *                       example: Jane Smith (EMP004)
 *
 *                     highlight_status:
 *                       type: string
 *                       description: Expiry status indicator
 *                       enum: [normal, warning, overdue]
 *                       example: warning
 *
 *       404:
 *         description: Case not found
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Case not found
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error
 */

// Get case history (all versions)
router.get("/:caseId/history", getCaseHistory);
/**
 * @swagger
 * /cases/{caseId}/history:
 *   get:
 *     tags: [Cases]
 *     summary: Get Case History
 *     description: |
 *       Retrieves the complete call log history for a specific case.
 *       - Fetches all entries from the `calllogs` table for the given Case ID.
 *       - Includes client name and employee details.
 *       - Records are sorted by latest `LogTimestamp` first.
 *       - Maintains full audit trail of case updates and transfers.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         description: Unique Case ID
 *         schema:
 *           type: string
 *         example: ABC-2026-Feb-001
 *
 *     responses:
 *       200:
 *         description: Case history fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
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
 *
 *                       CaseID:
 *                         type: string
 *                         example: ABC-2026-Feb-001
 *
 *                       ClientName:
 *                         type: string
 *                         example: ABC Pvt Ltd
 *
 *                       BuyerSupplierName:
 *                         type: string
 *                         example: ABC Buyer Pvt Ltd
 *
 *                       CallType:
 *                         type: string
 *                         example: Issue
 *
 *                       CallMode:
 *                         type: string
 *                         example: Call
 *
 *                       Priority:
 *                         type: string
 *                         example: High
 *
 *                       Status:
 *                         type: string
 *                         example: Open
 *
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-02-28
 *
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-07
 *
 *                       RemarksBuyerSupplier:
 *                         type: string
 *                         example: Waiting for confirmation from buyer
 *
 *                       RemarksInternal:
 *                         type: string
 *                         example: Escalated to support team
 *
 *                       ForwardedToUserID:
 *                         type: string
 *                         example: EMP004
 *
 *                       ModifiedBy:
 *                         type: string
 *                         example: EMP001
 *
 *                       LogTimestamp:
 *                         type: string
 *                         format: date-time
 *                         example: 2026-02-25T14:32:10Z
 *
 *                       formatted_date:
 *                         type: string
 *                         example: 2026-02-25 14:32:10
 *
 *                       modified_by_name:
 *                         type: string
 *                         example: John Doe (EMP001)
 *
 *                       forwarded_to_name:
 *                         type: string
 *                         example: Jane Smith (EMP004)
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       404:
 *         description: Case not found
 *
 *       500:
 *         description: Server error while fetching case history
 */
// Get logged calls table data 
router.get("/logged-calls", getLoggedCalls);
/**
 * @swagger
 * /cases/logged-calls:
 *   get:
 *     tags: [Cases]
 *     summary: Get Logged Calls (Latest Per Case)
 *     description: |
 *       Retrieves the latest logged call entry per case for the logged-in user.
 *
 *       - Returns only the most recent log (latest `LogTimestamp`) per CaseID.
 *       - Includes cases where the user is:
 *         • The creator (`ModifiedBy`)
 *         • The forwarded recipient (`ForwardedToUserID`)
 *       - Archived cases (`IsArchived = 1`) are excluded.
 *       - Supports filtering by:
 *         • Status
 *         • Date range (`LogTimestamp`)
 *       - Includes highlight status:
 *         • normal
 *         • warning (expiry within 2 days)
 *         • overdue (expiry passed)
 *       - Returns forwarded case count for notification badge.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: query
 *         name: status
 *         required: false
 *         schema:
 *           type: string
 *         description: Filter by case status
 *         example: Open
 *
 *       - in: query
 *         name: dateFrom
 *         required: false
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date for filtering by LogTimestamp
 *         example: 2026-02-01
 *
 *       - in: query
 *         name: dateTo
 *         required: false
 *         schema:
 *           type: string
 *           format: date
 *         description: End date for filtering by LogTimestamp
 *         example: 2026-02-28
 *
 *     responses:
 *       200:
 *         description: Logged calls fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 count:
 *                   type: integer
 *                   example: 8
 *
 *                 forwarded_notification:
 *                   type: integer
 *                   description: Count of cases forwarded to the logged-in user
 *                   example: 3
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *
 *                       LogID:
 *                         type: integer
 *                         example: 101
 *
 *                       CaseID:
 *                         type: string
 *                         example: ABC-2026-Feb-001
 *
 *                       ClientID:
 *                         type: integer
 *                         example: 45
 *
 *                       ClientName:
 *                         type: string
 *                         example: ABC Pvt Ltd
 *
 *                       ForwardedToUserID:
 *                         type: string
 *                         example: EMP004
 *
 *                       name:
 *                         type: string
 *                         description: Buyer or Supplier Name
 *                         example: XYZ Supplier Ltd
 *
 *                       CallType:
 *                         type: string
 *                         example: Complaint
 *
 *                       CallMode:
 *                         type: string
 *                         example: Email
 *
 *                       Priority:
 *                         type: string
 *                         example: High
 *
 *                       Status:
 *                         type: string
 *                         example: Open
 *
 *                       RemarksBuyerSupplier:
 *                         type: string
 *                         example: Client reported delayed shipment
 *
 *                       RemarksInternal:
 *                         type: string
 *                         example: Escalated to logistics team
 *
 *                       forwarded_to_name:
 *                         type: string
 *                         example: Jane Smith (EMP004)
 *
 *                       LogDate:
 *                         type: string
 *                         format: date
 *                         description: Date when log entry was created
 *                         example: 2026-02-20
 *
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-02-25
 *
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-02-27
 *
 *                       highlight_status:
 *                         type: string
 *                         enum: [normal, warning, overdue]
 *                         example: warning
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching logged calls
 */


//get all the clients details
router.get("/getAllClients", getAllClients);
/**
 * @swagger
 * /cases/getAllClients:
 *   get:
 *     tags: [Clients]
 *     summary: Get All Clients
 *     description: |
 *       Retrieves all registered clients.
 *       
 *       - Returns client basic details.
 *       - Sorted by ClientID in ascending order.
 *       - Includes formatted created and updated timestamps.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Clients retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Clients retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 15
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *
 *                       ClientID:
 *                         type: integer
 *                         example: 1
 *
 *                       ClientName:
 *                         type: string
 *                         example: ABC Pvt Ltd
 *
 *                       ShortForm:
 *                         type: string
 *                         example: ABC
 *
 *                       created_at:
 *                         type: string
 *                         example: 2026-02-23 10:15:30
 *
 *                       updated_at:
 *                         type: string
 *                         example: 2026-02-25 14:42:10
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching clients
 */
//get all the employee details
router.get("/employees", getAllEmployees);
/**
 * @swagger
 * /cases/employees:
 *   get:
 *     tags: [Employees]
 *     summary: Get All Employees
 *     description: |
 *       Retrieves all employees from the master database.
 *       
 *       - Returns employee basic information.
 *       - Includes module access flags (m1–m6).
 *       - Sorted alphabetically by employee name.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Employees retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Employees retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 25
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *
 *                       emp_id:
 *                         type: string
 *                         example: EMP001
 *
 *                       emp_name:
 *                         type: string
 *                         example: John Doe
 *
 *                       emp_email:
 *                         type: string
 *                         example: john.doe@company.com
 *
 *                       status:
 *                         type: string
 *                         example: Active
 *
 *                       manager:
 *                         type: string
 *                         example: EMP010
 *
 *                       module1:
 *                         type: integer
 *                         example: 1
 *
 *                       module2:
 *                         type: integer
 *                         example: 0
 *
 *                       module3:
 *                         type: integer
 *                         example: 1
 *
 *                       module4:
 *                         type: integer
 *                         example: 0
 *
 *                       module5:
 *                         type: integer
 *                         example: 1
 *
 *                       module6:
 *                         type: integer
 *                         example: 0
 *
 *                       flag:
 *                         type: integer
 *                         example: 1
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching employees
 */

router.get("/callTypes", getAllCallTypes);
/**
 * @swagger
 * /cases/callTypes:
 *   get:
 *     tags: [Cases]
 *     summary: Get All Call Types
 *     description: |
 *       Retrieves the list of all available call types.
 *
 *       - Fetches data from the `calltype` master table.
 *       - Results are sorted alphabetically by `callType`.
 *       - Used for dropdown selections when creating or updating cases.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Call types retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Call types retrieved successfully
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
 *
 *                       callType_id:
 *                         type: integer
 *                         example: 1
 *
 *                       callType:
 *                         type: string
 *                         example: Complaint
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching call types
 */
router.get("/callModes", getAllCallModes);

/**
 * @swagger
 * /cases/callModes:
 *   get:
 *     tags: [Cases]
 *     summary: Get All Call Modes
 *     description: |
 *       Retrieves the list of all available call modes.
 *
 *       - Fetches data from the `callmode` master table.
 *       - Results are sorted alphabetically by `callMode`.
 *       - Used for dropdown selections when creating or updating cases.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Call modes retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Call modes retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 4
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *
 *                       callMode_id:
 *                         type: integer
 *                         example: 1
 *
 *                       callMode:
 *                         type: string
 *                         example: Email
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching call modes
 */

router.get("/ariba-employees", getAllAribaEmp);

module.exports = router;