const express = require("express");
const router = express.Router();


const {
    superAdminCreateBackdated,
    superAdminModifyDirect,
    superAdminArchiveDirect,
    adminRaiseBackdatedRequest,
    adminRaiseModifyRequest,
    adminRaiseArchiveRequest,
    processAdminRequest,
    getAllRequests,
    getAllLatestCases,
    getArchivedCases,
    getArchivedcasehistory,
    getBackdatedRequestDetails,
    getAllBackdatedRequests

 
} = require("../controllers/backdateEntryController");


const { verifyToken, authorizeRoles  } = require("../middleware/authMiddleware");


// All routes require authentication
router.use(verifyToken);

router.post("/super-admin/backdated/create",authorizeRoles("SUPERADMIN"), superAdminCreateBackdated);
/**
 * @swagger
 * /backdate/super-admin/backdated/create:
 *   post:
 *     tags: [Backdated Requests]
 *     summary: Super Admin Create Backdated Case Entry
 *     description: |
 *       Allows a **Super Admin** to directly create or update a case with a **backdated timestamp**.
 *
 *       - Creates a **new case** if `caseId` is not provided.
 *       - Updates an **existing case** if `caseId` is provided.
 *       - The entry is created on behalf of another user (`username`).
 *       - The `created_at` timestamp in both `cases` and `calllogs` tables will use the provided `selectedDate`.
 *       - If `CallType` is **PO**, then `poSubtype` is mandatory.
 *       - Expiry date is automatically calculated from `FollowUpDate`.
 *       - Only accessible by **SUPERADMIN role**.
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
 *               - selectedDate
 *               - username
 *               - clientId
 *               - name
 *               - callType
 *               - callMode
 *               - priority
 *               - status
 *             properties:
 *
 *               selectedDate:
 *                 type: string
 *                 format: date-time
 *                 example: 2026-02-15 10:30:00
 *
 *               username:
 *                 type: string
 *                 description: Employee ID of the user for whom the entry is created
 *                 example: EMP001
 *
 *               clientId:
 *                 type: integer
 *                 example: 45
 *
 *               name:
 *                 type: string
 *                 description: Buyer or Supplier name
 *                 example: XYZ Supplier Ltd
 *
 *               callType:
 *                 type: string
 *                 example: Issue
 *
 *               poSubtype:
 *                 type: string
 *                 description: Required only if CallType = PO
 *                 example: PO Delay
 *
 *               callMode:
 *                 type: string
 *                 example: Email
 *
 *               priority:
 *                 type: string
 *                 example: High
 *
 *               forwardedTo:
 *                 type: string
 *                 description: Employee ID to whom the case is forwarded
 *                 example: EMP004
 *
 *               status:
 *                 type: string
 *                 example: Open
 *
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-02-20
 *
 *               remarksBuyer:
 *                 type: string
 *                 example: Buyer reported shipment delay
 *
 *               remarksInternal:
 *                 type: string
 *                 example: Escalated to logistics team
 *
 *               caseId:
 *                 type: string
 *                 description: Optional. Provide if updating an existing case
 *                 example: ABC-2026-Feb-001
 *
 *     responses:
 *       201:
 *         description: Backdated case entry created or updated successfully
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
 *                   example: New backdated case created
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Feb-010
 *
 *                     logId:
 *                       type: integer
 *                       example: 101
 *
 *                     intendedUser:
 *                       type: object
 *                       properties:
 *
 *                         emp_id:
 *                           type: string
 *                           example: EMP001
 *
 *                         emp_name:
 *                           type: string
 *                           example: John Doe
 *
 *                     backdatedDate:
 *                       type: string
 *                       format: date-time
 *                       example: 2026-02-15 10:30:00
 *
 *                     createdBy:
 *                       type: string
 *                       description: Super Admin who created the entry
 *                       example: EMP999
 *
 *                     status:
 *                       type: string
 *                       example: Open
 *
 *                     isNewCase:
 *                       type: boolean
 *                       example: true
 *
 *       400:
 *         description: Required fields missing or invalid data
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       403:
 *         description: Forbidden (User is not SUPERADMIN)
 *
 *       500:
 *         description: Server error
 */

router.put("/super-admin/backdated/modify/:caseId",authorizeRoles("SUPERADMIN"), superAdminModifyDirect);

/**
 * @swagger
 * /backdate/super-admin/backdated/modify/{caseId}:
 *   put:
 *     tags: [Backdated Requests]
 *     summary: Super Admin Modify Backdated Case Entry
 *     description: |
 *       Allows a **Super Admin** to modify an existing case by creating a **new backdated call log entry**.
 *
 *       - Updates the `cases` table with the latest owner, status, and follow-up date.
 *       - Inserts a **new record in calllogs** with the provided backdated timestamp (`selectedDate`).
 *       - Maintains full audit history instead of overwriting existing records.
 *       - If `CallType` is **PO**, `poSubtype` is mandatory.
 *       - If a field is not provided, the **previous value from the latest call log is used**.
 *       - Only accessible by **SUPERADMIN role**.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         example: ABC-2026-Feb-001
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - selectedDate
 *               - username
 *             properties:
 *
 *               selectedDate:
 *                 type: string
 *                 format: date-time
 *                 description: Backdated timestamp for the log entry
 *                 example: 2026-02-15 11:30:00
 *
 *               username:
 *                 type: string
 *                 description: Employee ID of the user on whose behalf the entry is modified
 *                 example: EMP001
 *
 *               name:
 *                 type: string
 *                 description: Buyer or Supplier name
 *                 example: XYZ Supplier Ltd
 *
 *               callType:
 *                 type: string
 *                 example: Issue
 *
 *               poSubtype:
 *                 type: string
 *                 description: Required if CallType = PO
 *                 example: PO Delay
 *
 *               callMode:
 *                 type: string
 *                 example: Email
 *
 *               priority:
 *                 type: string
 *                 example: High
 *
 *               forwardedTo:
 *                 type: string
 *                 description: Employee ID to whom the case is forwarded
 *                 example: EMP004
 *
 *               status:
 *                 type: string
 *                 example: Follow-up
 *
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-02-20
 *
 *               remarksBuyer:
 *                 type: string
 *                 example: Buyer requested urgent resolution
 *
 *               remarksInternal:
 *                 type: string
 *                 example: Escalated to operations team
 *
 *     responses:
 *       200:
 *         description: Case modified successfully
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
 *                   example: Case modified successfully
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
 *                       example: 210
 *
 *                     modifiedBy:
 *                       type: string
 *                       description: Super Admin who performed the modification
 *                       example: EMP999
 *
 *                     status:
 *                       type: string
 *                       example: Follow-up
 *
 *       400:
 *         description: Missing required fields or invalid data
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       403:
 *         description: Forbidden (User is not SUPERADMIN)
 *
 *       404:
 *         description: Case not found
 *
 *       500:
 *         description: Server error
 */

router.put("/super-admin/backdated/archive/:caseId",authorizeRoles("SUPERADMIN"), superAdminArchiveDirect);
/**
 * @swagger
 * /backdate/super-admin/backdated/archive/{caseId}:
 *   put:
 *     tags: [Backdated Requests]
 *     summary: Super Admin Archive Case
 *     description: |
 *       Allows a **Super Admin** to archive a case directly.
 *
 *       - Marks all existing `calllogs` for the case as **archived (IsArchived = 1)**.
 *       - Updates the `cases` table status to **Archived**.
 *       - Inserts a **new archive log entry** in the `calllogs` table to maintain the audit trail.
 *       - Archive action requires **remarks** explaining the reason for archiving.
 *       - Only accessible by **SUPERADMIN role**.
 *       - Requires JWT authentication.
 *
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         description: Case ID to be archived
 *         example: ABC-2026-Feb-001
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - remarks
 *             properties:
 *
 *               remarks:
 *                 type: string
 *                 description: Reason for archiving the case
 *                 example: Case resolved and no further action required
 *
 *     responses:
 *       200:
 *         description: Case archived successfully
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
 *                   example: Case archived successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Feb-001
 *
 *                     archivedBy:
 *                       type: string
 *                       description: Employee ID of the Super Admin who archived the case
 *                       example: EMP999
 *
 *                     remarks:
 *                       type: string
 *                       example: Case resolved and no further action required
 *
 *       400:
 *         description: Case ID or remarks missing
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       403:
 *         description: Forbidden (User is not SUPERADMIN)
 *
 *       500:
 *         description: Server error
 */

router.post("/admin/requests/backdated",authorizeRoles("ADMIN"), adminRaiseBackdatedRequest);
/**
 * @swagger
 * /backdate/admin/requests/backdated:
 *   post:
 *     tags: [Backdated Requests]
 *     summary: Admin Raise Backdated Request
 *     description: |
 *       Allows an **Admin** to submit a request for creating a **backdated case entry**.
 *
 *       - The request is stored in the `backdatedrequests` table.
 *       - Status will be **PENDING** until reviewed by a **Super Admin**.
 *       - A **new Case ID is generated automatically**.
 *       - If `CallType` is **PO**, then **PO subtype is required**.
 *       - Requires **request remarks** explaining the reason for backdating.
 *       - Requires **JWT authentication**.
 *       - Only accessible by **ADMIN role**.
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
 *               - selectedDate
 *               - username
 *               - clientId
 *               - name
 *               - callType
 *               - callMode
 *               - priority
 *               - status
 *               - requestRemarks
 *             properties:
 *
 *               selectedDate:
 *                 type: string
 *                 format: date-time
 *                 description: Backdated timestamp for the entry
 *                 example: 2026-02-15T10:30:00Z
 *
 *               username:
 *                 type: string
 *                 description: Employee ID of the user for whom the entry is being created
 *                 example: EMP101
 *
 *               clientId:
 *                 type: integer
 *                 description: Client ID
 *                 example: 5
 *
 *               name:
 *                 type: string
 *                 description: Buyer or Supplier Name
 *                 example: ABC Supplier Pvt Ltd
 *
 *               callType:
 *                 type: string
 *                 description: Type of call
 *                 example: Complaint
 *
 *               poSubtype:
 *                 type: string
 *                 description: Required only when CallType is PO
 *                 example: PO Delay
 *
 *               callMode:
 *                 type: string
 *                 description: Mode of communication
 *                 example: Email
 *
 *               priority:
 *                 type: string
 *                 example: High
 *
 *               forwardedTo:
 *                 type: string
 *                 description: Employee ID to whom the case should be forwarded
 *                 example: EMP205
 *
 *               status:
 *                 type: string
 *                 example: Open
 *
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-02-20
 *
 *               remarksBuyer:
 *                 type: string
 *                 example: Supplier reported delayed shipment
 *
 *               remarksInternal:
 *                 type: string
 *                 example: Investigating with logistics team
 *
 *               requestRemarks:
 *                 type: string
 *                 description: Reason for requesting backdated entry
 *                 example: System was down on the original date
 *
 *     responses:
 *       201:
 *         description: Backdated request submitted successfully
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
 *                   example: Backdated request submitted for approval
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     requestId:
 *                       type: integer
 *                       example: 12
 *
 *                     caseId:
 *                       type: string
 *                       example: ABC-2026-Mar-004
 *
 *                     intendedUser:
 *                       type: object
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP101
 *
 *                         emp_name:
 *                           type: string
 *                           example: John Doe
 *
 *                     requestRemark:
 *                       type: string
 *                       example: System was down on the original date
 *
 *                     status:
 *                       type: string
 *                       example: PENDING
 *
 *                     requestType:
 *                       type: string
 *                       example: CREATE
 *
 *       400:
 *         description: Validation error or missing fields
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       403:
 *         description: Forbidden (User is not ADMIN)
 *
 *       500:
 *         description: Server error
 */

router.post("/admin/requests/modify/:caseId", authorizeRoles("ADMIN"), adminRaiseModifyRequest);
/**
 * @swagger
 * /backdate/admin/requests/modify/{caseId}:
 *   post:
 *     summary: Raise a backdated modification request for a case
 *     description: Admin can raise a request to modify an existing case. The request will be sent for approval.
 *     tags: [Backdated Requests]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         description: Case ID to be modified
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - selectedDate
 *               - username
 *               - requestRemarks
 *             properties:
 *               selectedDate:
 *                 type: string
 *                 format: date
 *                 example: "2025-03-01"
 *               username:
 *                 type: string
 *                 description: Employee ID of the intended user
 *                 example: "EMP123"
 *               name:
 *                 type: string
 *                 example: "ABC Supplier"
 *               callType:
 *                 type: string
 *                 example: "PO"
 *               poSubtype:
 *                 type: string
 *                 example: "PO Change"
 *               callMode:
 *                 type: string
 *                 example: "Email"
 *               priority:
 *                 type: string
 *                 example: "High"
 *               forwardedTo:
 *                 type: string
 *                 example: "EMP456"
 *               status:
 *                 type: string
 *                 example: "Open"
 *               followUpDate:
 *                 type: string
 *                 format: date
 *                 example: "2025-03-10"
 *               remarksBuyer:
 *                 type: string
 *                 example: "Buyer requested modification"
 *               remarksInternal:
 *                 type: string
 *                 example: "Internal follow-up required"
 *               requestRemarks:
 *                 type: string
 *                 description: Reason for modification request
 *                 example: "Need to update call type and follow-up date"
 *     responses:
 *       201:
 *         description: Modification request submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Modification request submitted for approval
 *                 data:
 *                   type: object
 *                   properties:
 *                     requestId:
 *                       type: integer
 *                       example: 101
 *                     caseId:
 *                       type: string
 *                       example: "CASE-1001"
 *                     status:
 *                       type: string
 *                       example: "PENDING"
 *                     requestType:
 *                       type: string
 *                       example: "MODIFY"
 *       400:
 *         description: Validation error
 *       404:
 *         description: Case not found
 *       500:
 *         description: Server error
 */

router.post("/admin/requests/archive/:caseId",authorizeRoles("ADMIN"), adminRaiseArchiveRequest);
/**
 * @swagger
 * /backdate/admin/requests/archive/{caseId}:
 *   post:
 *     summary: Raise a backdated archive request for a case
 *     description: Admin can raise a request to archive an existing case. The request will be sent for approval.
 *     tags: [Backdated Requests]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         description: Case ID that needs to be archived
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - requestRemarks
 *             properties:
 *               requestRemarks:
 *                 type: string
 *                 description: Reason for requesting case archive
 *                 example: "Case resolved earlier but not archived, requesting backdated archive."
 *     responses:
 *       201:
 *         description: Archive request submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Archive request submitted for approval
 *                 data:
 *                   type: object
 *                   properties:
 *                     requestId:
 *                       type: integer
 *                       example: 102
 *                     caseId:
 *                       type: string
 *                       example: "CASE-1005"
 *                     status:
 *                       type: string
 *                       example: "Pending"
 *                     requestType:
 *                       type: string
 *                       example: "ARCHIVE"
 *       400:
 *         description: Case ID or request remarks missing
 *       404:
 *         description: Case not found
 *       500:
 *         description: Server error
 */
//super admin to get all the request (view menu)
router.get("/super-admin/getAllRequests",authorizeRoles("SUPERADMIN"), getAllRequests);

/**
 * @swagger
 * /backdate/super-admin/getAllRequests:
 *   get:
 *     summary: Get all backdated requests
 *     description: Super Admin can retrieve all backdated create, modify, and archive requests submitted by admins.
 *     tags: [Backdated Requests]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Successfully retrieved all requests
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       RequestID:
 *                         type: integer
 *                         example: 15
 *                       RequestType:
 *                         type: string
 *                         example: BACKDATED_CREATE
 *                       CaseID:
 *                         type: string
 *                         example: CASE-1002
 *                       Status:
 *                         type: string
 *                         example: PENDING
 *                       RequestDate:
 *                         type: string
 *                         format: date
 *                         example: 2025-03-01
 *                       created_at:
 *                         type: string
 *                         format: date-time
 *                         example: 2025-03-04T10:15:30.000Z
 *                       AdminName:
 *                         type: string
 *                         example: "Rahul Sharma"
 *                       ResolverName:
 *                         type: string
 *                         nullable: true
 *                         example: "Super Admin"
 *                       ResolvedDate:
 *                         type: string
 *                         format: date-time
 *                         nullable: true
 *                         example: 2025-03-05T09:10:00.000Z
 *                       IntendedUser:
 *                         type: object
 *                         nullable: true
 *                         properties:
 *                           emp_id:
 *                             type: string
 *                             example: EMP102
 *                           emp_name:
 *                             type: string
 *                             example: "Amit Verma"
 *                       remarks:
 *                         type: object
 *                         properties:
 *                           requestRemark:
 *                             type: string
 *                             example: "Need to create backdated case"
 *                           buyerRemark:
 *                             type: string
 *                             nullable: true
 *                             example: "Buyer requested urgent support"
 *                           internalRemark:
 *                             type: string
 *                             nullable: true
 *                             example: "Handled internally"
 *                           rejectRemark:
 *                             type: string
 *                             nullable: true
 *                             example: "Insufficient details provided"
 *       401:
 *         description: Unauthorized - Invalid or missing token
 *       403:
 *         description: Forbidden - Only SUPERADMIN can access this API
 *       500:
 *         description: Server error while fetching requests
 */

//Super admin to approve or reject the admin request

router.put("/super-admin/requests/:requestId/process", authorizeRoles("SUPERADMIN"), processAdminRequest);

/**
 * @swagger
 * /backdate/super-admin/requests/{requestId}/process:
 *   put:
 *     summary: Approve or reject admin backdated request
 *     description: |
 *       Allows the Super Admin to process a pending admin backdated request.
 *       The Super Admin can either **APPROVE** or **REJECT** the request.
 *
 *       Request Types handled:
 *       - BACKDATED_CREATE → Creates a new case and call log.
 *       - BACKDATED_MODIFY → Updates an existing case and creates a modification log.
 *       - BACKDATED_ARCHIVE → Archives the case and marks related logs as archived.
 *
 *       If the request is **rejected**, a rejection remark is required.
 *     tags: [Backdated Requests]
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID of the backdated request to process
 *         example: 12
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - action
 *             properties:
 *               action:
 *                 type: string
 *                 description: Action to perform on the request
 *                 enum: [APPROVED, REJECTED]
 *                 example: APPROVED
 *               remarks:
 *                 type: string
 *                 description: Required when rejecting the request
 *                 example: "Request rejected due to incorrect data"
 *
 *     responses:
 *       200:
 *         description: Request processed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Request approved successfully
 *
 *       400:
 *         description: Invalid request data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: Valid request ID and action (APPROVED/REJECTED) required
 *
 *       404:
 *         description: Pending request not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: Pending request not found
 *
 *       401:
 *         description: Unauthorized - Invalid or missing token
 *
 *       403:
 *         description: Forbidden - Only SUPERADMIN can process requests
 *
 *       500:
 *         description: Server error while processing request
 */



//admin and super to get all the latest cases to modify and archive

router.get("/all-latest-cases", getAllLatestCases);

/**
 * @swagger
 * /backdate/all-latest-cases:
 *   get:
 *     summary: Get all latest cases
 *     description: |
 *       Retrieves the **latest log entry for every case** in the system.
 *       Only **non-archived cases** are returned.
 *
 *       The API:
 *       - Fetches case details from `cases`, `calllogs`, and `clients`.
 *       - Returns only the **most recent log (latest update) per CaseID**.
 *       - Includes case metadata like call type, priority, status, remarks, and follow-up details.
 *       - Calculates a **highlight status** based on expiry date:
 *         - `normal` → Expiry date is more than 2 days away.
 *         - `warning` → Expiry date is within the next 2 days.
 *         - `overdue` → Expiry date has already passed.
 *
 *     tags: [Cases]
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Latest cases retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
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
 *                       LogID:
 *                         type: integer
 *                         example: 105
 *
 *                       CaseID:
 *                         type: string
 *                         example: CLT001234
 *
 *                       ClientID:
 *                         type: integer
 *                         example: 2
 *
 *                       ClientName:
 *                         type: string
 *                         example: SAP Ariba
 *
 *                       ForwardedToUserID:
 *                         type: string
 *                         example: EMP102
 *
 *                       name:
 *                         type: string
 *                         example: Buyer ABC Pvt Ltd
 *
 *                       CallType:
 *                         type: string
 *                         example: PO
 *
 *                       PO_subtype:
 *                         type: string
 *                         example: PO Creation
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
 *                         example: Buyer reported issue with PO creation
 *
 *                       RemarksInternal:
 *                         type: string
 *                         example: Escalated to L2 team
 *
 *                       forwarded_to_name:
 *                         type: string
 *                         example: John Doe (EMP102)
 *
 *                       modified_by_name:
 *                         type: string
 *                         example: Jane Smith (EMP201)
 *
 *                       LogDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-06
 *
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-08
 *
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-10
 *
 *                       IsArchived:
 *                         type: integer
 *                         example: 0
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
 *         description: Server error while fetching latest cases
 */

//superadmin to get all the archived cases

router.post("/archived-cases",authorizeRoles("SUPERADMIN"), getArchivedCases);

/**
 * @swagger
 * /backdate/archived-cases:
 *   post:
 *     summary: Get archived cases
 *     description: |
 *       Retrieves all archived cases from the system.
 *       The API returns the **latest archived log entry per case**.
 *
 *       Optional filters:
 *       - **startDate**
 *       - **endDate**
 *
 *       If both dates are provided, the API returns archived cases where the
 *       archive date (`created_at`) falls within the specified range.
 *
 *     tags: [Cases]
 *     security:
 *       - bearerAuth: []
 *
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               startDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-03-01
 *               endDate:
 *                 type: string
 *                 format: date
 *                 example: 2026-03-06
 *
 *     responses:
 *       200:
 *         description: Archived cases retrieved successfully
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
 *                   example: Archived cases retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 3
 *
 *                 filters:
 *                   type: object
 *                   properties:
 *                     startDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-01
 *                     endDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-06
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       LogID:
 *                         type: integer
 *                         example: 101
 *
 *                       CaseID:
 *                         type: string
 *                         example: CLT000123
 *
 *                       ClientID:
 *                         type: integer
 *                         example: 5
 *
 *                       ClientName:
 *                         type: string
 *                         example: SAP Ariba
 *
 *                       BuyerSupplierName:
 *                         type: string
 *                         example: ABC Pvt Ltd
 *
 *                       CallType:
 *                         type: string
 *                         example: PO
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
 *                         example: Archived
 *
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-04
 *
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-06
 *
 *                       archived_date:
 *                         type: string
 *                         example: 2026-03-06 10:30:45
 *
 *                       forwarded_to_name:
 *                         type: string
 *                         example: John Doe (EMP102)
 *
 *                       modified_by_name:
 *                         type: string
 *                         example: Jane Smith (EMP205)
 *
 *                       created_by_name:
 *                         type: string
 *                         example: Admin User (EMP001)
 *
 *                       current_owner_name:
 *                         type: string
 *                         example: Support Agent (EMP150)
 *
 *       401:
 *         description: Unauthorized (Invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching archived cases
 */

router.get("/archived-cases/:caseId/history",authorizeRoles("SUPERADMIN"), getArchivedcasehistory);

/**
 * @swagger
 * /backdate/archived-cases/{caseId}/history:
 *   get:
 *     summary: Get archived case history
 *     description: |
 *       Retrieves the **complete activity history of an archived case**.
 *       This includes all call logs related to the case along with case details,
 *       user information, remarks, and timestamps.
 *
 *       Accessible only by **SUPERADMIN**.
 *
 *     tags: [Archived Cases]
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique Case ID
 *         example: CLT000123
 *
 *     responses:
 *       200:
 *         description: Archived case history retrieved successfully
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
 *                   example: Archived case history retrieved successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     case_info:
 *                       type: object
 *                       properties:
 *                         CaseID:
 *                           type: string
 *                           example: CLT000123
 *
 *                         ClientID:
 *                           type: integer
 *                           example: 5
 *
 *                         ClientName:
 *                           type: string
 *                           example: SAP Ariba
 *
 *                         CreatedBy:
 *                           type: string
 *                           example: EMP101
 *
 *                         created_by_name:
 *                           type: string
 *                           example: John Doe (EMP101)
 *
 *                         CurrentOwner:
 *                           type: string
 *                           example: EMP205
 *
 *                         current_owner_name:
 *                           type: string
 *                           example: Jane Smith (EMP205)
 *
 *                         CurrentStatus:
 *                           type: string
 *                           example: Archived
 *
 *                     summary:
 *                       type: object
 *                       properties:
 *                         total_activities:
 *                           type: integer
 *                           example: 6
 *
 *                         archived_entries:
 *                           type: integer
 *                           example: 2
 *
 *                         first_activity:
 *                           type: string
 *                           example: 2026-02-28 09:12:45
 *
 *                         last_activity:
 *                           type: string
 *                           example: 2026-03-05 16:20:10
 *
 *                     history:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           LogID:
 *                             type: integer
 *                             example: 101
 *
 *                           CaseID:
 *                             type: string
 *                             example: CLT000123
 *
 *                           forwarded_to_name:
 *                             type: string
 *                             example: Support Agent (EMP210)
 *
 *                           modified_by_name:
 *                             type: string
 *                             example: Admin User (EMP001)
 *
 *                           name:
 *                             type: string
 *                             example: ABC Pvt Ltd
 *
 *                           CallType:
 *                             type: string
 *                             example: PO
 *
 *                           PO_subtype:
 *                             type: string
 *                             example: Change Order
 *
 *                           CallMode:
 *                             type: string
 *                             example: Email
 *
 *                           Priority:
 *                             type: string
 *                             example: High
 *
 *                           Status:
 *                             type: string
 *                             example: Closed
 *
 *                           FollowUpDate:
 *                             type: string
 *                             format: date
 *                             example: 2026-03-04
 *
 *                           ExpiryDate:
 *                             type: string
 *                             format: date
 *                             example: 2026-03-06
 *
 *                           RemarksBuyerSupplier:
 *                             type: string
 *                             example: Supplier requested PO modification
 *
 *                           RemarksInternal:
 *                             type: string
 *                             example: Verified with procurement team
 *
 *                           IsArchived:
 *                             type: integer
 *                             example: 1
 *
 *                           activity_date:
 *                             type: string
 *                             example: 2026-03-05 16:20:10
 *
 *       400:
 *         description: Case ID is required
 *
 *       404:
 *         description: No records found for this case
 *
 *       500:
 *         description: Server error while fetching archived case history
 */
//superadmin to get the details of the request by request id
router.get("/backdated-requests/:requestId",authorizeRoles("SUPERADMIN"), getBackdatedRequestDetails);

/**
 * @swagger
 * /backdate/backdated-requests/{requestId}:
 *   get:
 *     summary: Get backdated request details
 *     description: Retrieve detailed information of a specific backdated request including admin, resolver, and request data.
 *     tags:
 *       - Backdated Requests
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: integer
 *         description: Unique ID of the backdated request
 *     responses:
 *       200:
 *         description: Backdated request details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Backdated request details retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     requestId:
 *                       type: integer
 *                       example: 101
 *                     adminDetails:
 *                       type: object
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP001
 *                         name:
 *                           type: string
 *                           example: John Doe
 *                     requestType:
 *                       type: string
 *                       example: MODIFY_CASE
 *                     caseId:
 *                       type: integer
 *                       example: 5001
 *                     status:
 *                       type: string
 *                       example: APPROVED
 *                     requestDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-05
 *                     approverRemarks:
 *                       type: string
 *                       example: Approved after verification
 *                     resolverDetails:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP005
 *                         name:
 *                           type: string
 *                           example: Jane Smith
 *                     resolvedDate:
 *                       type: string
 *                       format: date-time
 *                       example: 2026-03-05 14:30:00
 *                     createdAt:
 *                       type: string
 *                       example: 2026-03-05 12:00:00
 *                     updatedAt:
 *                       type: string
 *                       example: 2026-03-05 14:30:00
 *                     requestDetails:
 *                       type: object
 *                       description: Parsed JSON request data
 *                     clientDetails:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         ClientID:
 *                           type: integer
 *                           example: 12
 *                         ClientName:
 *                           type: string
 *                           example: ABC Corporation
 *                         Client_shortForm:
 *                           type: string
 *                           example: ABC
 *                     intendedUserDetails:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         emp_id:
 *                           type: string
 *                           example: EMP010
 *                         emp_name:
 *                           type: string
 *                           example: Rahul Sharma
 *                         emp_email:
 *                           type: string
 *                           example: rahul.sharma@company.com
 *       400:
 *         description: Request ID is required
 *       404:
 *         description: Backdated request not found
 *       500:
 *         description: Server error while fetching request details
 */


router.get("/backdated-requests", getAllBackdatedRequests);


module.exports = router;