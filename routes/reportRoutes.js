const express = require("express");
const router = express.Router();

const {
 getReportsData,
 getCaseHistoryForReport,
 exportReportsToCSV 
} = require("../controllers/reportController");

const { verifyToken, authorizeRoles  } = require("../middleware/authMiddleware");

// All routes require authentication
router.use(verifyToken);

router.post("/super-admin/reportData",authorizeRoles("SUPERADMIN", "ADMIN"),getReportsData);
/**
 * @swagger
 * /reports/super-admin/reportData:
 *   post:
 *     summary: Get reports data with filters
 *     description: Retrieve reports data based on optional filters like Case ID, date range, username, and client ID. Returns the latest call log entry for each case.
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               caseId:
 *                 type: string
 *                 example: "CASE123"
 *               startDate:
 *                 type: string
 *                 format: date
 *                 example: "2025-01-01"
 *               endDate:
 *                 type: string
 *                 format: date
 *                 example: "2025-01-31"
 *               username:
 *                 type: string
 *                 example: "EMP001"
 *               clientId:
 *                 type: integer
 *                 example: 12
 *     responses:
 *       200:
 *         description: Reports data retrieved successfully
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
 *                   example: Reports data retrieved successfully
 *                 count:
 *                   type: integer
 *                   example: 5
 *                 filters:
 *                   type: object
 *                   properties:
 *                     caseId:
 *                       type: string
 *                       nullable: true
 *                       example: "CASE123"
 *                     startDate:
 *                       type: string
 *                       format: date
 *                       nullable: true
 *                       example: "2025-01-01"
 *                     endDate:
 *                       type: string
 *                       format: date
 *                       nullable: true
 *                       example: "2025-01-31"
 *                     username:
 *                       type: string
 *                       nullable: true
 *                       example: "EMP001"
 *                     clientId:
 *                       type: integer
 *                       nullable: true
 *                       example: 12
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       LogID:
 *                         type: integer
 *                         example: 101
 *                       CaseID:
 *                         type: string
 *                         example: "CASE123"
 *                       forwarded_to_name:
 *                         type: string
 *                         example: "John Doe (EMP002)"
 *                       modified_by_name:
 *                         type: string
 *                         example: "Jane Smith (EMP003)"
 *                       name:
 *                         type: string
 *                         example: "ABC Traders"
 *                       CallType:
 *                         type: string
 *                         example: "Purchase Order"
 *                       PO_subtype:
 *                         type: string
 *                         example: "Delayed Delivery"
 *                       CallMode:
 *                         type: string
 *                         example: "Phone"
 *                       Priority:
 *                         type: string
 *                         example: "High"
 *                       Status:
 *                         type: string
 *                         example: "Open"
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: "2025-02-10"
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: "2025-02-20"
 *                       RemarksBuyerSupplier:
 *                         type: string
 *                         example: "Waiting for confirmation"
 *                       RemarksInternal:
 *                         type: string
 *                         example: "Escalated to manager"
 *                       created_date:
 *                         type: string
 *                         example: "2025-02-01 10:30:00"
 *                       ClientID:
 *                         type: integer
 *                         example: 12
 *                       ClientName:
 *                         type: string
 *                         example: "XYZ Corporation"
 *                       created_by_name:
 *                         type: string
 *                         example: "Admin User (EMP001)"
 *                       CurrentOwner:
 *                         type: string
 *                         example: "EMP002"
 *                       CurrentStatus:
 *                         type: string
 *                         example: "Open"
 *       500:
 *         description: Server error while fetching reports data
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
 *                   example: Server error while fetching reports data
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */
router.get("/:caseId/history",authorizeRoles("SUPERADMIN", "ADMIN"), getCaseHistoryForReport);
/**
 * @swagger
 * /reports/{caseId}/history:
 *   get:
 *     summary: Get case history for report
 *     description: Retrieve complete call log history for a specific case including activity details, summary, and case information.
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: caseId
 *         required: true
 *         schema:
 *           type: string
 *         description: Case ID for which history should be retrieved
 *         example: "CASE123"
 *     responses:
 *       200:
 *         description: Case history retrieved successfully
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
 *                   example: Case history retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     case_info:
 *                       type: object
 *                       properties:
 *                         CaseID:
 *                           type: string
 *                           example: "CASE123"
 *                         ClientID:
 *                           type: integer
 *                           example: 10
 *                         ClientName:
 *                           type: string
 *                           example: "ABC Pvt Ltd"
 *                         CreatedBy:
 *                           type: string
 *                           example: "EMP001"
 *                         created_by_name:
 *                           type: string
 *                           example: "John Doe (EMP001)"
 *                         CurrentOwner:
 *                           type: string
 *                           example: "EMP002"
 *                         current_owner_name:
 *                           type: string
 *                           example: "Jane Smith (EMP002)"
 *                         CurrentStatus:
 *                           type: string
 *                           example: "Open"
 *                     summary:
 *                       type: object
 *                       properties:
 *                         total_activities:
 *                           type: integer
 *                           example: 5
 *                         first_activity:
 *                           type: string
 *                           example: "2025-01-10 09:30:00"
 *                         last_activity:
 *                           type: string
 *                           example: "2025-01-15 14:20:00"
 *                         is_archived:
 *                           type: boolean
 *                           example: false
 *                     history:
 *                       type: array
 *                       description: All call log history records for the case
 *                       items:
 *                         type: object
 *                         properties:
 *                           LogID:
 *                             type: integer
 *                             example: 101
 *                           CaseID:
 *                             type: string
 *                             example: "CASE123"
 *                           forwarded_to_name:
 *                             type: string
 *                             example: "Jane Smith (EMP002)"
 *                           modified_by_name:
 *                             type: string
 *                             example: "John Doe (EMP001)"
 *                           name:
 *                             type: string
 *                             example: "ABC Supplier"
 *                           CallType:
 *                             type: string
 *                             example: "Complaint"
 *                           PO_subtype:
 *                             type: string
 *                             example: "Delivery Delay"
 *                           CallMode:
 *                             type: string
 *                             example: "Email"
 *                           Priority:
 *                             type: string
 *                             example: "High"
 *                           Status:
 *                             type: string
 *                             example: "Follow_up"
 *                           FollowUpDate:
 *                             type: string
 *                             format: date
 *                             example: "2025-01-20"
 *                           ExpiryDate:
 *                             type: string
 *                             format: date
 *                             example: "2025-01-30"
 *                           RemarksBuyerSupplier:
 *                             type: string
 *                             example: "Supplier will update tomorrow"
 *                           RemarksInternal:
 *                             type: string
 *                             example: "Need approval from manager"
 *                           IsArchived:
 *                             type: integer
 *                             example: 0
 *                           activity_date:
 *                             type: string
 *                             example: "2025-01-15 14:20:00"
 *                           ClientID:
 *                             type: integer
 *                             example: 10
 *                           ClientName:
 *                             type: string
 *                             example: "ABC Pvt Ltd"
 *                           CurrentOwner:
 *                             type: string
 *                             example: "EMP002"
 *                           current_owner_name:
 *                             type: string
 *                             example: "Jane Smith (EMP002)"
 *                           CurrentStatus:
 *                             type: string
 *                             example: "Open"
 *       400:
 *         description: Case ID is required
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
 *                   example: Case ID is required
 *       404:
 *         description: No history found for this case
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
 *                   example: No history found for this case
 *       500:
 *         description: Server error while fetching case history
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
 *                   example: Server error while fetching case history
 *                 error:
 *                   type: string
 *                   example: Internal server error
 */

router.post("/exportReportsToCSV",authorizeRoles("SUPERADMIN", "ADMIN"), exportReportsToCSV );

module.exports = router;