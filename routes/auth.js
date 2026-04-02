const express = require("express");
const router = express.Router();

const {
 login
} = require("../controllers/auth");

router.post("/login",login);
/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication APIs
 */

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Employee Login
 *     description: |
 *       Authenticates employee using email and password.
 *       - Only active employees (status = 1) can login.
 *       - Returns JWT token on successful authentication.
 *       - Employee can have multiple roles.
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *
 *               email:
 *                 type: string
 *                 format: email
 *                 example: siddesh.dr@ahanait.com
 *
 *               password:
 *                 type: string
 *                 example: 1234567
 *
 *     responses:
 *       200:
 *         description: Login successful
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
 *                   example: Login successful
 *
 *                 token:
 *                   type: string
 *                   description: JWT authentication token
 *                   example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *
 *                 data:
 *                   type: object
 *                   properties:
 *
 *                     emp_id:
 *                       type: string
 *                       example: EMP001
 *
 *                     emp_name:
 *                       type: string
 *                       example: Siddesh D R
 *
 *                     emp_email:
 *                       type: string
 *                       example: siddesh.dr@ahanait.com
 *
 *                     role:
 *                       type: array
 *                       description: List of roles assigned to employee
 *                       items:
 *                         type: string
 *                       example: ["ADMIN", "USER"]
 *
 *       400:
 *         description: Email and password required
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Email and password required
 *
 *       401:
 *         description: Invalid email or password
 *         content:
 *           application/json:
 *             examples:
 *               invalidEmail:
 *                 value:
 *                   success: false
 *                   message: Invalid email
 *               invalidPassword:
 *                 value:
 *                   success: false
 *                   message: Invalid password
 *
 *       403:
 *         description: Employee inactive
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Employee inactive
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: Server error
 */








module.exports = router;
