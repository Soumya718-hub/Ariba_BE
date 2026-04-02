const express = require("express");
const router = express.Router();

const {

    getUserDashboardCounts,
    markForwardedAsSeen,
    getUserFilteredCases,
    getWeeklySummary,
    getAdminDashboardCounts,
    getAdminFilteredCases,
    debugCaseCounts

} = require("../controllers/dashboard");

const { verifyToken, authorizeRoles  } = require("../middleware/authMiddleware");

// All routes require authentication
router.use(verifyToken);
//user routes
router.get("/user/dashboard/counts", getUserDashboardCounts);
/**
 * @swagger
 * /dashboard/user/dashboard/counts:
 *   get:
 *     summary: Get user dashboard counts
 *     description: |
 *       Retrieves dashboard statistics for the logged-in user.
 *       The counts are calculated based on the **latest activity per case** where the user:
 *       - Modified the case
 *       - Was forwarded the case
 *
 *       The API returns:
 *       - Total cases handled by the user
 *       - Case counts by status (Open, Resolved, Pending Updates, Follow-up, Closed)
 *       - Total forwarded cases
 *       - Unseen forwarded cases (notifications)
 *       - Recent unseen forwarded cases (max 5)
 *
 *       Authentication is required and the user ID is derived from the **JWT token (`req.user.emp_id`)**.
 *
 *     tags:
 *       - User Dashboard
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Dashboard counts retrieved successfully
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
 *                   example: Dashboard counts retrieved successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     counts:
 *                       type: object
 *                       properties:
 *                         total_calls:
 *                           type: integer
 *                           example: 42
 *
 *                         open_calls:
 *                           type: integer
 *                           example: 10
 *
 *                         resolved_calls:
 *                           type: integer
 *                           example: 8
 *
 *                         pending_updates_calls:
 *                           type: integer
 *                           example: 6
 *
 *                         follow_up_calls:
 *                           type: integer
 *                           example: 5
 *
 *                         closed_calls:
 *                           type: integer
 *                           example: 9
 *
 *                         forwarded:
 *                           type: integer
 *                           description: Total number of cases forwarded to the user
 *                           example: 4
 *
 *                     notification:
 *                       type: object
 *                       properties:
 *                         has_unseen:
 *                           type: boolean
 *                           example: true
 *
 *                         unseen_count:
 *                           type: integer
 *                           description: Number of unseen forwarded cases
 *                           example: 2
 *
 *                         total_forwarded:
 *                           type: integer
 *                           example: 4
 *
 *                         message:
 *                           type: string
 *                           example: You have 2 unread forwarded cases
 *
 *                         recent_unseen:
 *                           type: array
 *                           description: List of the most recent unseen forwarded cases
 *                           items:
 *                             type: object
 *                             properties:
 *                               CaseID:
 *                                 type: string
 *                                 example: CLT001245
 *
 *                               forwarded_to_name:
 *                                 type: string
 *                                 example: Rahul Sharma (EMP102)
 *
 *                               forwarded_by_name:
 *                                 type: string
 *                                 example: John Doe (EMP101)
 *
 *                               name:
 *                                 type: string
 *                                 example: ABC Pvt Ltd
 *
 *                               CallType:
 *                                 type: string
 *                                 example: PO
 *
 *                               Priority:
 *                                 type: string
 *                                 example: High
 *
 *                               Status:
 *                                 type: string
 *                                 example: Open
 *
 *                               forwarded_date:
 *                                 type: string
 *                                 example: 2026-03-09 11:20:00
 *
 *                               minutes_ago:
 *                                 type: integer
 *                                 example: 15
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching dashboard counts
 */
router.post("/user/forwarded/seen", markForwardedAsSeen);
/**
 * @swagger
 * /dashboard/user/forwarded/seen:
 *   post:
 *     summary: Mark forwarded cases as seen
 *     description: |
 *       Marks forwarded cases as **seen** for the logged-in user.
 *
 *       Behavior:
 *       - If **caseId is provided**, only that specific forwarded case will be marked as seen.
 *       - If **caseId is not provided**, all unseen forwarded cases for the user will be marked as seen.
 *
 *       The user is identified from the **JWT token (`req.user.emp_id`)**.
 *
 *     tags:
 *       - User Dashboard
 *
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
 *               caseId:
 *                 type: string
 *                 description: Case ID of the forwarded case to mark as seen
 *                 example: CLT001245
 *
 *     responses:
 *       200:
 *         description: Forwarded cases marked as seen successfully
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
 *                   example: Forwarded cases marked as seen
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while updating forwarded cases
 */
router.post("/user/dashboard/filtered-cases", getUserFilteredCases);
/**
 * @swagger
 * /dashboard/user/dashboard/filtered-cases:
 *   post:
 *     summary: Get filtered cases for user dashboard
 *     description: |
 *       Retrieves cases for the logged-in user based on the **dashboard card type** and optional **date filters**.
 *
 *       The API returns the **latest activity per case** where the user is either:
 *       - The **current owner**
 *       - The **forwarded recipient**
 *       - The **modifier of the case**
 *
 *       Supported card types:
 *       - `total`
 *       - `open`
 *       - `resolved`
 *       - `pending_updates`
 *       - `follow_up`
 *       - `closed`
 *       - `forwarded`
 *       - `forwarded_to_me`
 *
 *       Optional date filtering can be applied using `startDate` and `endDate`.
 *
 *       The user ID is automatically taken from the **JWT token (`req.user.emp_id`)**.
 *
 *     tags:
 *       - User Dashboard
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
 *               - cardType
 *             properties:
 *               cardType:
 *                 type: string
 *                 description: Dashboard card type used to filter cases
 *                 enum:
 *                   - total
 *                   - open
 *                   - resolved
 *                   - pending_updates
 *                   - follow_up
 *                   - closed
 *                   - forwarded
 *                   - forwarded_to_me
 *                 example: open
 *
 *               startDate:
 *                 type: string
 *                 format: date
 *                 description: Optional start date filter
 *                 example: 2026-03-01
 *
 *               endDate:
 *                 type: string
 *                 format: date
 *                 description: Optional end date filter
 *                 example: 2026-03-09
 *
 *     responses:
 *       200:
 *         description: Filtered cases retrieved successfully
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
 *                   example: open cases retrieved successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     card_type:
 *                       type: string
 *                       example: open
 *
 *                     filters:
 *                       type: object
 *                       properties:
 *                         startDate:
 *                           type: string
 *                           format: date
 *                           example: 2026-03-01
 *
 *                         endDate:
 *                           type: string
 *                           format: date
 *                           example: 2026-03-09
 *
 *                     summary:
 *                       type: object
 *                       properties:
 *                         total_records:
 *                           type: integer
 *                           example: 12
 *
 *                         unique_cases:
 *                           type: integer
 *                           example: 12
 *
 *                     cases:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           LogID:
 *                             type: integer
 *                             example: 1023
 *
 *                           CaseID:
 *                             type: string
 *                             example: CLT001245
 *
 *                           forwarded_to_name:
 *                             type: string
 *                             example: Rahul Sharma (EMP102)
 *
 *                           modified_by_name:
 *                             type: string
 *                             example: John Doe (EMP101)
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
 *                             example: PO Creation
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
 *                             example: Open
 *
 *                           FollowUpDate:
 *                             type: string
 *                             format: date
 *                             example: 2026-03-10
 *
 *                           ExpiryDate:
 *                             type: string
 *                             format: date
 *                             example: 2026-03-12
 *
 *                           RemarksBuyerSupplier:
 *                             type: string
 *                             example: Buyer reported PO issue
 *
 *                           RemarksInternal:
 *                             type: string
 *                             example: Investigating with procurement team
 *
 *                           activity_date:
 *                             type: string
 *                             example: 2026-03-09 10:45:00
 *
 *                           ClientID:
 *                             type: integer
 *                             example: 5
 *
 *                           ClientName:
 *                             type: string
 *                             example: SAP Ariba
 *
 *                           created_by_name:
 *                             type: string
 *                             example: Admin User (EMP001)
 *
 *       400:
 *         description: Card type is required or invalid
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while fetching filtered cases
 */

//admin and superadmin routes

router.get("/admin/dashboard/weekly-summary",authorizeRoles("SUPERADMIN", "ADMIN"), getWeeklySummary);
/**
 * @swagger
 * /dashboard/admin/dashboard/weekly-summary:
 *   get:
 *     summary: Get weekly dashboard summary
 *     description: |
 *       Retrieves the **weekly summary of case activities** for the current week (Monday–Sunday).
 *
 *       The API aggregates call log data and returns **daily counts for different case statuses** including:
 *       - Total calls
 *       - Open calls
 *       - Pending updates
 *       - Follow-up cases
 *       - Resolved cases
 *       - Closed cases
 *       - Forwarded cases
 *       - Archived cases
 *
 *       The response is structured for **graph/chart visualization** in the admin dashboard.
 *
 *     tags:
 *       - Admin Dashboard
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Weekly summary retrieved successfully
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
 *                   example: Weekly summary retrieved successfully
 *
 *                 data:
 *                   type: array
 *                   description: Weekly graph data (Monday to Sunday)
 *                   items:
 *                     type: object
 *                     properties:
 *                       day:
 *                         type: string
 *                         description: Short name of the day
 *                         example: Mon
 *
 *                       date:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-09
 *
 *                       total:
 *                         type: integer
 *                         example: 15
 *
 *                       open:
 *                         type: integer
 *                         example: 5
 *
 *                       pending_updates:
 *                         type: integer
 *                         example: 3
 *
 *                       followup:
 *                         type: integer
 *                         example: 2
 *
 *                       resolved:
 *                         type: integer
 *                         example: 2
 *
 *                       closed:
 *                         type: integer
 *                         example: 1
 *
 *                       forwarded:
 *                         type: integer
 *                         example: 1
 *
 *                       archived:
 *                         type: integer
 *                         example: 1
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while retrieving weekly summary
 */
router.get("/admin/dashboard/counts",authorizeRoles("SUPERADMIN", "ADMIN"), getAdminDashboardCounts);
/**
 * @swagger
 * /dashboard/admin/dashboard/counts:
 *   get:
 *     summary: Get admin dashboard counts
 *     description: |
 *       Retrieves **overall case statistics for the admin dashboard**.
 *
 *       The API returns the total number of cases and counts grouped by case status.
 *       Archived cases are excluded from the calculation.
 *
 *       Status categories included:
 *       - Open
 *       - Resolved
 *       - Follow Up
 *       - Pending Updates
 *       - Closed
 *
 *       These counts are used to populate the **admin dashboard cards**.
 *
 *     tags:
 *       - Admin Dashboard
 *
 *     security:
 *       - bearerAuth: []
 *
 *     responses:
 *       200:
 *         description: Admin dashboard counts retrieved successfully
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
 *                   example: Admin dashboard counts retrieved successfully
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     cards:
 *                       type: object
 *                       properties:
 *                         total_calls:
 *                           type: integer
 *                           example: 120
 *
 *                         open_calls:
 *                           type: integer
 *                           example: 35
 *
 *                         resolved_calls:
 *                           type: integer
 *                           example: 28
 *
 *                         follow_up_calls:
 *                           type: integer
 *                           example: 20
 *
 *                         pending_updates:
 *                           type: integer
 *                           example: 18
 *
 *                         closed_calls:
 *                           type: integer
 *                           example: 19
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while retrieving dashboard counts
 */
router.post("/admin/dashboard/filtered-cases",authorizeRoles("SUPERADMIN", "ADMIN"), getAdminFilteredCases);
/**
 * @swagger
 * /dashboard/admin/dashboard/filtered-cases:
 *   post:
 *     summary: Get filtered cases for admin dashboard
 *     description: |
 *       Retrieves cases for the **Admin Dashboard** based on the selected **card type** and optional **date range filters**.
 *
 *       The API returns the **latest activity for each case** and filters them based on the case status stored in `cases.CurrentStatus`.
 *
 *       Supported card types:
 *       - `total`
 *       - `open`
 *       - `resolved`
 *       - `follow_up`
 *       - `pending_updates`
 *       - `closed`
 *
 *       Archived cases are automatically excluded from the results.
 *
 *     tags:
 *       - Admin Dashboard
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
 *               - cardType
 *             properties:
 *               cardType:
 *                 type: string
 *                 description: Dashboard card type used to filter cases
 *                 enum:
 *                   - total
 *                   - open
 *                   - resolved
 *                   - follow_up
 *                   - pending_updates
 *                   - closed
 *                 example: open
 *
 *               startDate:
 *                 type: string
 *                 format: date
 *                 description: Optional start date filter
 *                 example: 2026-03-01
 *
 *               endDate:
 *                 type: string
 *                 format: date
 *                 description: Optional end date filter
 *                 example: 2026-03-09
 *
 *     responses:
 *       200:
 *         description: Filtered cases retrieved successfully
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
 *                   example: open cases retrieved successfully
 *
 *                 count:
 *                   type: integer
 *                   example: 12
 *
 *                 filters:
 *                   type: object
 *                   properties:
 *                     cardType:
 *                       type: string
 *                       example: open
 *
 *                     startDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-01
 *
 *                     endDate:
 *                       type: string
 *                       format: date
 *                       example: 2026-03-09
 *
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       LogID:
 *                         type: integer
 *                         example: 1203
 *
 *                       CaseID:
 *                         type: string
 *                         example: CLT001245
 *
 *                       forwarded_to_name:
 *                         type: string
 *                         example: Rahul Sharma (EMP102)
 *
 *                       modified_by_name:
 *                         type: string
 *                         example: John Doe (EMP101)
 *
 *                       name:
 *                         type: string
 *                         example: ABC Pvt Ltd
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
 *                       FollowUpDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-10
 *
 *                       ExpiryDate:
 *                         type: string
 *                         format: date
 *                         example: 2026-03-12
 *
 *                       RemarksBuyerSupplier:
 *                         type: string
 *                         example: Buyer reported issue with PO
 *
 *                       RemarksInternal:
 *                         type: string
 *                         example: Investigating with procurement team
 *
 *                       created_date:
 *                         type: string
 *                         example: 2026-03-09 10:45:00
 *
 *                       ClientID:
 *                         type: integer
 *                         example: 5
 *
 *                       ClientName:
 *                         type: string
 *                         example: SAP Ariba
 *
 *                       created_by_name:
 *                         type: string
 *                         example: Admin User (EMP001)
 *
 *       400:
 *         description: Card type is required or invalid
 *
 *       401:
 *         description: Unauthorized (invalid or missing token)
 *
 *       500:
 *         description: Server error while retrieving filtered cases
 */

router.get("/admin/dashboard/debugCaseCounts", debugCaseCounts);

module.exports = router;