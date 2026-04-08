const { pool, pool1 } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

const { 
  generateCaseId, 
  calculateExpiryDate,
  checkCasePermission 
} = require("../helpers/helper");

//get all clients details
const getAllClients = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    // Query to fetch all clients
    const [rows] = await pool.query(
      `SELECT 
        ClientID,
        ClientName,
        Client_shortForm,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
      FROM clients 
      ORDER BY ClientID ASC`
    );

    // Check if clients exist
    if (rows.length === 0) {
      infoLog(endpoint, "No clients found - returning empty array");
      
      return res.status(200).json({
        success: true,
        message: "No clients found",
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} clients`);

    // Return success response with clients data
    res.status(200).json({
      success: true,
      message: "Clients retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all clients failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching clients",
      error: error.message
    });
  }
};

const getAllEmployees = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    // Query to fetch all employees
    const [rows] = await pool.query(
      `SELECT 
        emp_id,
        emp_name,
        emp_email,
        status,
        manager,
        m1 as module1,
        m2 as module2,
        m3 as module3,
        m4 as module4,
        m5 as module5,
        m6 as module6,
        flag
      FROM master.emp 
      ORDER BY emp_name ASC`
    );

    // Check if employees exist
    if (rows.length === 0) {
      infoLog(endpoint, "No employees found - returning empty array");
      
      return res.status(200).json({
        success: true,
        message: "No employees found",
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} employees`);

    // Return success response with employees data
    res.status(200).json({
      success: true,
      message: "Employees retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all employees failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching employees",
      error: error.message
    });
  }
};
// Get the latest entry for the particular case
 const getLatestCaseDetails = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;

    
    const [rows] = await pool.query(
      `SELECT 
        cl.*,
        c.ClientName,
        cs.ClientID,
        Client_shortForm as ClientShortForm,
        DATE_FORMAT(cl.LogTimestamp, '%Y-%m-%d') as LogDate,
        CONCAT(e.emp_name, ' (', e.emp_id, ')') as modified_by_name,
        CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name,
        CASE 
          WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) <= 2 
               AND DATEDIFF(cl.ExpiryDate, CURDATE()) >= 0 THEN 'warning'
          WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) < 0 THEN 'overdue'
          ELSE 'normal'
        END as highlight_status
      FROM calllogs cl
      JOIN cases cs ON cl.CaseID = cs.CaseID
      JOIN clients c ON cs.ClientID = c.ClientID
      LEFT JOIN master.emp e ON cl.ModifiedBy = e.emp_id
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      WHERE cl.CaseID = ?
      ORDER BY cl.LogTimestamp DESC
      LIMIT 1`,
      [caseId]
    );

    if (rows.length === 0) {
      errorLog(endpoint, `Case not found with ID: ${caseId}`);
      
      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved latest case details for CaseID: ${caseId}`);

    res.status(200).json({
      success: true,
      data: rows[0]
    });

  } catch (error) {
    errorLog(endpoint, `Get latest case details failed for CaseID ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
};


// GET ALL LOGS FOR A CASE (version history)
const getCaseHistory = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;

    const [rows] = await pool.query(
      `SELECT 
        cl.*,
        c.ClientName,
        DATE_FORMAT(cl.LogTimestamp, '%Y-%m-%d %H:%i:%s') as formatted_date,
        CONCAT(e.emp_name, ' (', e.emp_id, ')') as modified_by_name,
        CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name
      FROM calllogs cl
      JOIN cases cs ON cl.CaseID = cs.CaseID
      JOIN clients c ON cs.ClientID = c.ClientID
      LEFT JOIN master.emp e ON cl.ModifiedBy = e.emp_id
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      WHERE cl.CaseID = ?
      ORDER BY cl.LogTimestamp DESC`,
      [caseId]
    );

    // Check if case history exists
    if (rows.length === 0) {
      infoLog(endpoint, `No history found for CaseID: ${caseId} - returning empty array`);
      
      return res.status(200).json({
        success: true,
        message: "No history found for this case",
        count: 0,
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} history records for CaseID: ${caseId}`);

    res.status(200).json({
      success: true,
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get case history failed for CaseID ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
};

// GET LOGGED CALLS TABLE DATA 
const getLoggedCalls = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const userId = req.user.emp_id;
    const { status, dateFrom, dateTo } = req.query;

    let query = `
      WITH UserCases AS (
        SELECT DISTINCT cl.CaseID
        FROM calllogs cl
        WHERE (cl.ModifiedBy = ? OR cl.ForwardedToUserID = ?)
          AND cl.IsArchived = 0
      ),
      LastTransferCheck AS (
        SELECT 
          CaseID,
          ModifiedBy as last_transfer_by,
          ROW_NUMBER() OVER (PARTITION BY CaseID ORDER BY created_at DESC) as rn
        FROM calllogs
        WHERE TransferType = 'TRANSFER'
      ),
      CasesToExclude AS (
        SELECT CaseID
        FROM LastTransferCheck
        WHERE rn = 1 AND last_transfer_by = ?
      )
      SELECT 
        cl.LogID,
        cl.CaseID,
        cs.ClientID,
        c.ClientName,
        cl.ForwardedToUserID,
        cl.BuyerSupplierName as name,
        cl.CallType,
        cl.CallMode,
        cl.Priority,
        cl.Status,
        cl.RemarksBuyerSupplier,
        cl.RemarksInternal,
        CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name,
        DATE_FORMAT(cl.created_at, '%Y-%m-%d') as LogDate,
        cl.FollowUpDate,
        cl.ExpiryDate,
        cl.created_at as activity_timestamp,  
        CASE 
          WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) <= 2 
               AND DATEDIFF(cl.ExpiryDate, CURDATE()) >= 0 THEN 'warning'
          WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) < 0 THEN 'overdue'
          ELSE 'normal'
        END as highlight_status,
        ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.LogTimestamp DESC) as rn
      FROM calllogs cl
      JOIN cases cs ON cl.CaseID = cs.CaseID
      JOIN clients c ON cs.ClientID = c.ClientID
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      WHERE cl.CaseID IN (SELECT CaseID FROM UserCases)
        AND cl.CaseID NOT IN (SELECT CaseID FROM CasesToExclude)
        AND cl.IsArchived = 0
    `;

    const params = [userId, userId, userId];

    if (status) {
      query += ` AND cl.Status = ?`;
      params.push(status);
    }

    if (dateFrom && dateTo) {
      query += ` AND DATE(cl.LogTimestamp) BETWEEN ? AND ?`;
      params.push(dateFrom, dateTo);
    }

    // ✅ Order by activity_timestamp DESC to get latest first
    const finalQuery = `SELECT * FROM (${query}) as t WHERE t.rn = 1 ORDER BY t.activity_timestamp DESC`;
    
    const [rows] = await pool.query(finalQuery, params);

    // Get count of forwarded cases for notification
    const [forwardedCount] = await pool.query(
      `SELECT COUNT(DISTINCT cl.CaseID) as count 
       FROM calllogs cl
       JOIN cases cs ON cl.CaseID = cs.CaseID
       WHERE cl.ForwardedToUserID = ? 
         AND cl.TransferType = 'FORWARD'
         AND cl.IsArchived = 0`, 
      [userId]
    );

    res.status(200).json({
      success: true,
      count: rows.length,
      data: rows,
      forwarded_notification: forwardedCount[0].count
    });

  } catch (error) {
    errorLog(endpoint, `Get logged calls failed: ${error.message}`);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

const createCase = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const {
      clientId,
      name,
      callType,
      poSubtype,
      callMode,
      priority,
      forwardedTo, 
      status,
      followUpDate,
      remarksBuyer,
      remarksInternal
    } = req.body;

    // Validation
    if (!clientId || !name || !callType || !callMode || !priority || !status) {
      errorLog(endpoint, "Required fields missing for case creation");
      
      return res.status(400).json({
        success: false,
        message: "Required fields are missing",
        required: ["clientId", "name", "callType", "callMode", "priority", "status"]
      });
    }

    let finalPoSubtype = null;

    if (callType === "PO") {
      if (!poSubtype) {
        errorLog(endpoint, "PO subtype missing when CallType is PO");
        
        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }
      finalPoSubtype = poSubtype;
    }
    
    // Get client details
    const [clientRows] = await pool.query(
      `SELECT Client_shortForm FROM clients WHERE ClientID = ?`,
      [clientId]
    );

    if (clientRows.length === 0) {
      errorLog(endpoint, `Invalid client ID: ${clientId}`);
      
      return res.status(400).json({
        success: false,
        message: "Invalid client ID"
      });
    }

    const clientShortName = clientRows[0].Client_shortForm;
    const loggedInUser = req.user.emp_id;

    // Calculate expiry date using helper function
    const expiryDate = calculateExpiryDate(followUpDate);

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Generate case ID
      const caseId = await generateCaseId(clientShortName);
      
      // Insert into cases table WITH LATEST INFO
      await connection.query(
        `INSERT INTO cases (
          CaseID, 
          ClientID, 
          CreatedBy,
          CurrentStatus,
          CurrentOwner,
          LastUpdatedBy,
          LastFollowUpDate
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          caseId, 
          clientId, 
          loggedInUser,
          status,
          forwardedTo || loggedInUser, // If forwarded, that person is owner, else creator
          loggedInUser,
          followUpDate
        ]
      );

      // Insert into calllogs (forwardedTo can be null or a user ID)
      const [result] = await connection.query(
        `INSERT INTO calllogs (
          CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
          CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          caseId,
          forwardedTo,
          loggedInUser,
          name,
          callType,
          finalPoSubtype,
          callMode,
          priority,
          status,
          followUpDate,
          expiryDate,
          remarksBuyer,
          remarksInternal
        ]
      );

      await connection.commit();
      connection.release();

      // Determine current owner
      const currentOwner = forwardedTo || loggedInUser;
      
      // Simple response message
      let message = "Case created successfully";
      if (forwardedTo && forwardedTo !== loggedInUser) {
        message = `Case created and forwarded successfully`;
      } else if (forwardedTo && forwardedTo === loggedInUser) {
        message = `Case created and assigned successfully`;
      }

      // Success Log
      infoLog(endpoint, `Case created successfully with ID: ${caseId}`);

      res.status(201).json({
        success: true,
        message: message,
        data: {
          caseId: caseId,
          logId: result.insertId,
          createdBy: loggedInUser,
          forwardedTo: forwardedTo ,
          currentOwner: currentOwner,
          status: status
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Create case failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};


const updateCase = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const {
      caseId,
      name,
      callType,
      callMode,
      poSubtype,
      priority,
      forwardedTo,
      status,
      followUpDate,
      remarksBuyer,
      remarksInternal
    } = req.body;

    // Validation
    if (!caseId) {
      errorLog(endpoint, "Case ID missing for update operation");
      
      return res.status(400).json({
        success: false,
        message: "Case ID is required for update"
      });
    }

    const loggedInUser = req.user.emp_id;

    // Check if user has permission to update this case
    const permissionCheck = await checkCasePermission(caseId, loggedInUser);
    
    if (!permissionCheck.hasPermission) {
      errorLog(endpoint, `Permission denied for case update: ${caseId} - ${permissionCheck.message}`);
      
      return res.status(403).json({
        success: false,
        message: permissionCheck.message
      });
    }

    // Get current case details before update
    const [currentCaseRows] = await pool.query(
      `SELECT * FROM calllogs 
       WHERE CaseID = ? 
       ORDER BY created_at DESC 
       LIMIT 1`,
      [caseId]
    );

    if (currentCaseRows.length === 0) {
      errorLog(endpoint, `Case not found for update: ${caseId}`);
      
      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    const currentCase = currentCaseRows[0];

    // Check if case is already Resolved or Closed
    const nonEditableStatuses = ['Resolved', 'Closed', 'Archived'];
    if (nonEditableStatuses.includes(currentCase.Status)) {
      errorLog(endpoint, `Cannot update case ${caseId} - already ${currentCase.Status}`);
      
      return res.status(400).json({
        success: false,
        message: `Cannot update case because it is already ${currentCase.Status}`,
        data: {
          caseId: caseId,
          currentStatus: currentCase.Status
        }
      });
    }

    // Determine final CallType (if not provided use previous)
    const finalCallType = callType || currentCase.CallType;

    let finalPoSubtype = null;

    // If CallType is PO → subtype required
    if (finalCallType === "PO") {
      const subtypeToUse = poSubtype || currentCase.PO_subtype;

      if (!subtypeToUse) {
        errorLog(endpoint, `PO subtype missing for case ${caseId} with PO CallType`);
        
        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }

      finalPoSubtype = subtypeToUse;
    }

    // Calculate expiry date using helper function
    const expiryDate = calculateExpiryDate(followUpDate);

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Insert new record into calllogs with TransferType
      const [result] = await connection.query(
        `INSERT INTO calllogs (
          CaseID, ForwardedToUserID, TransferType, ModifiedBy, BuyerSupplierName,
          CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          caseId,
          forwardedTo,
          'FORWARD', // Set as FORWARD (not TRANSFER) for regular updates
          loggedInUser,
          name || currentCase.BuyerSupplierName,
          callType || currentCase.CallType,
          finalPoSubtype, 
          callMode || currentCase.CallMode,
          priority || currentCase.Priority,
          status || currentCase.Status,
          followUpDate || currentCase.FollowUpDate,
          expiryDate,
          remarksBuyer || currentCase.RemarksBuyerSupplier,
          remarksInternal || currentCase.RemarksInternal
        ] 
      );

      // UPDATE the cases table with latest information
      await connection.query(
        `UPDATE cases 
         SET 
           CurrentStatus = ?,
           CurrentOwner = ?,
           LastUpdatedBy = ?,
           LastFollowUpDate = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE CaseID = ?`,
        [
          status || currentCase.Status,
          forwardedTo || currentCase.ForwardedToUserID || currentCase.ModifiedBy,
          loggedInUser,
          followUpDate || currentCase.FollowUpDate,
          caseId
        ]
      );

      await connection.commit();
      connection.release();

      // Prepare response message based on action
      let actionMessage = "Case updated successfully";
      if (forwardedTo && forwardedTo !== currentCase.ForwardedToUserID) {
        actionMessage = `Case forwarded to user ${forwardedTo}. You no longer have edit access.`;
      }

      // Create update message for logging
      const updateMessage = `Case ${caseId} updated by ${loggedInUser}. New status: ${status || currentCase.Status}`;
      infoLog(endpoint, updateMessage);

      res.status(200).json({
        success: true,
        message: actionMessage,
        data: {
          caseId: caseId,
          logId: result.insertId,
          updatedBy: loggedInUser,
          forwardedTo: forwardedTo,
          status: status || currentCase.Status,
          transferType: 'FORWARD',
          nextEditableBy: forwardedTo || (currentCase.ForwardedToUserID || loggedInUser),
          permissionMessage: forwardedTo ? 
            `This case is now owned by user ${forwardedTo}. Only they can edit it further.` : 
            `You can still edit this case until you forward it.`
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Update case failed for ${req.body.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// Transfer case to another employee
const transferCase = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId, transferToEmpId } = req.body;

    // Validation
    if (!caseId || !transferToEmpId) {
      errorLog(endpoint, "Case ID or Transfer To Employee ID missing");
      
      return res.status(400).json({
        success: false,
        message: "Case ID and Transfer To Employee ID are required"
      });
    }

    const loggedInUser = req.user.emp_id;

    // Check if user has permission to transfer this case
    const permissionCheck = await checkCasePermission(caseId, loggedInUser);
    
    if (!permissionCheck.hasPermission) {
      errorLog(endpoint, `Permission denied for case transfer: ${caseId} - ${permissionCheck.message}`);
      
      return res.status(403).json({
        success: false,
        message: permissionCheck.message
      });
    }

    // Check if transferTo employee exists and is active
    const [empRows] = await pool.query(
      `SELECT emp_id, emp_name, status FROM master.emp WHERE emp_id = ? AND status = 1`,
      [transferToEmpId]
    );

    if (empRows.length === 0) {
      errorLog(endpoint, `Invalid or inactive employee ID for transfer: ${transferToEmpId}`);
      
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive employee ID"
      });
    }

    const transferToEmpName = empRows[0].emp_name;

    // Get current case details
    const [currentCaseRows] = await pool.query(
      `SELECT * FROM calllogs 
       WHERE CaseID = ? 
       ORDER BY created_at DESC 
       LIMIT 1`,
      [caseId]
    );

    if (currentCaseRows.length === 0) {
      errorLog(endpoint, `Case not found for transfer: ${caseId}`);
      
      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    const currentCase = currentCaseRows[0];

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Insert new record into calllogs with transfer information
      const [result] = await connection.query(
        `INSERT INTO calllogs (
          CaseID, ForwardedToUserID, TransferType, ModifiedBy, BuyerSupplierName,
          CallType, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? ,? ,?)`,
        [
          caseId,
          transferToEmpId, // New owner
          'TRANSFER', // Mark as TRANSFER instead of FORWARD
          loggedInUser,
          currentCase.BuyerSupplierName,
          currentCase.CallType,
          currentCase.CallMode,
          currentCase.Priority,
          currentCase.Status,
          currentCase.FollowUpDate,
          currentCase.ExpiryDate,
          currentCase.RemarksBuyerSupplier,
          currentCase.RemarksInternal
        ]
      );

      // Update cases table with new owner
      await connection.query(
        `UPDATE cases 
         SET 
           CurrentOwner = ?,
           LastUpdatedBy = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE CaseID = ?`,
        [transferToEmpId, loggedInUser, caseId]
      );

      await connection.commit();
      connection.release();

      // Success Log
      infoLog(endpoint, `Case ${caseId} transferred successfully to ${transferToEmpName}`);

      res.status(200).json({
        success: true,
        message: `Case transferred successfully to ${transferToEmpName}`,
        data: {
          caseId: caseId,
          logId: result.insertId,
          transferredBy: loggedInUser,
          transferredTo: transferToEmpId,
          transferredToName: transferToEmpName,
          newOwner: transferToEmpId,
          transferType: 'TRANSFER'
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Transfer case failed for ${req.body.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while transferring case",
      error: error.message
    });
  }
};
//bulk transfer (superadmin)
// ==================== BULK TRANSFER CASES (SUPER ADMIN - WITH DUPLICATE CHECK) ====================
// Helper function to validate bulk transfer input
const validateBulkTransferInput = (caseIds, transferToEmpId, endpoint) => {
  if (!caseIds || !Array.isArray(caseIds) || caseIds.length === 0) {
    errorLog(endpoint, "Case IDs array missing or empty for bulk transfer");
    return { valid: false, status: 400, message: "Case IDs array is required and cannot be empty" };
  }

  if (!transferToEmpId) {
    errorLog(endpoint, "Transfer To Employee ID missing for bulk transfer");
    return { valid: false, status: 400, message: "Transfer To Employee ID is required" };
  }

  return { valid: true };
};

// Helper function to validate transfer target employee for bulk transfer controller
const validateTransferEmployee = async (transferToEmpId, endpoint) => {
  const [empRows] = await pool.query(
    `SELECT emp_id, emp_name, status FROM master.emp WHERE emp_id = ? AND status = 1`,
    [transferToEmpId]
  );

  if (empRows.length === 0) {
    errorLog(endpoint, `Invalid or inactive employee ID for bulk transfer: ${transferToEmpId}`);
    return { valid: false, status: 400, message: "Invalid or inactive employee ID" };
  }

  return { valid: true, empName: empRows[0].emp_name };
};

// Helper function to validate same client for all cases for bulk transfer controller
const validateSameClient = async (caseIds, endpoint) => {
  const [clientCheck] = await pool.query(
    `SELECT 
      COUNT(DISTINCT ClientID) as clientCount,
      GROUP_CONCAT(DISTINCT ClientID) as clientIds
     FROM cases 
     WHERE CaseID IN (?)`,
    [caseIds]
  );

  if (clientCheck[0].clientCount > 1) {
    errorLog(endpoint, `Bulk transfer failed: Cases belong to different clients - ${clientCheck[0].clientIds}`);
    return { 
      valid: false, 
      status: 400, 
      message: "All cases must belong to the same client for bulk transfer",
      data: {
        clientCount: clientCheck[0].clientCount,
        clientIds: clientCheck[0].clientIds
      }
    };
  }

  return { valid: true };
};

// Helper function to process single case transfer for bulk transfer controller
const processSingleCaseTransfer = async (connection, caseId, transferToEmpId, loggedInUser, transferToEmpName, endpoint) => {
  // Get current case details
  const [currentCaseRows] = await connection.query(
    `SELECT c.CurrentOwner, c.ClientID, cl.* 
     FROM cases c
     JOIN calllogs cl ON c.CaseID = cl.CaseID
     WHERE c.CaseID = ? 
     ORDER BY cl.created_at DESC 
     LIMIT 1`,
    [caseId]
  );

  if (currentCaseRows.length === 0) {
    errorLog(endpoint, `Case ${caseId} not found during bulk transfer`);
    return { success: false, caseId, reason: "Case not found" };
  }

  const currentCase = currentCaseRows[0];

  // Skip if already owned by target user
  if (currentCase.CurrentOwner === transferToEmpId) {
    return { 
      success: false, 
      skipped: true,
      caseId, 
      currentOwner: transferToEmpId, 
      reason: `Case already owned by ${transferToEmpName}` 
    };
  }

  // Insert new record into calllogs
  const [result] = await connection.query(
    `INSERT INTO calllogs (
      CaseID, ForwardedToUserID, TransferType, ModifiedBy, BuyerSupplierName,
      CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
      ExpiryDate, RemarksBuyerSupplier, RemarksInternal
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      caseId, transferToEmpId, 'TRANSFER', loggedInUser,
      currentCase.BuyerSupplierName, currentCase.CallType, currentCase.PO_subtype,
      currentCase.CallMode, currentCase.Priority, currentCase.Status,
      currentCase.FollowUpDate, currentCase.ExpiryDate,
      currentCase.RemarksBuyerSupplier, currentCase.RemarksInternal
    ]
  );

  // Update cases table with new owner
  await connection.query(
    `UPDATE cases 
     SET CurrentOwner = ?,
         LastUpdatedBy = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE CaseID = ?`,
    [transferToEmpId, loggedInUser, caseId]
  );

  return {
    success: true,
    caseId,
    logId: result.insertId,
    previousOwner: currentCase.CurrentOwner || 'unassigned',
    transferredTo: transferToEmpId,
    transferredToName: transferToEmpName,
    transferType: 'TRANSFER'
  };
};

// Helper function to build response message for bulk transfer controller
const buildBulkTransferMessage = (successfulCount, skippedCount) => {
  if (successfulCount > 0 && skippedCount > 0) {
    return `${successfulCount} cases transferred, ${skippedCount} cases skipped (already owned)`;
  }
  if (successfulCount > 0) {
    return `All ${successfulCount} cases transferred successfully`;
  }
  if (skippedCount > 0) {
    return `No cases transferred. ${skippedCount} cases are already owned`;
  }
  return "No cases were transferred";
};

// Main bulkTransferCases function 
const bulkTransferCases = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseIds, transferToEmpId } = req.body;

    // Validate input
    const inputValidation = validateBulkTransferInput(caseIds, transferToEmpId, endpoint);
    if (!inputValidation.valid) {
      return res.status(inputValidation.status).json({
        success: false,
        message: inputValidation.message
      });
    }

    const loggedInUser = req.user.emp_id;

    // Validate employee
    const empValidation = await validateTransferEmployee(transferToEmpId, endpoint);
    if (!empValidation.valid) {
      return res.status(empValidation.status).json({
        success: false,
        message: empValidation.message
      });
    }

    const transferToEmpName = empValidation.empName;

    // Validate same client
    const clientValidation = await validateSameClient(caseIds, endpoint);
    if (!clientValidation.valid) {
      return res.status(clientValidation.status).json({
        success: false,
        message: clientValidation.message,
        data: clientValidation.data
      });
    }

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      const results = {
        successful: [],
        failed: [],
        skipped: []
      };

      // Process each case
      for (const caseId of caseIds) {
        const result = await processSingleCaseTransfer(
          connection, caseId, transferToEmpId, loggedInUser, transferToEmpName, endpoint
        );
        
        if (result.success) {
          results.successful.push(result);
        } else if (result.skipped) {
          results.skipped.push(result);
        } else {
          results.failed.push(result);
        }
      }

      await connection.commit();
      connection.release();

      // Build response
      const message = buildBulkTransferMessage(results.successful.length, results.skipped.length);

      infoLog(endpoint, `Bulk transfer completed - Total: ${caseIds.length}, Successful: ${results.successful.length}, Skipped: ${results.skipped.length}, Failed: ${results.failed.length}`);

      res.status(200).json({
        success: true,
        message: message,
        data: {
          totalProcessed: caseIds.length,
          successful: results.successful.length,
          skipped: results.skipped.length,
          failed: results.failed.length,
          transferredTo: {
            emp_id: transferToEmpId,
            emp_name: transferToEmpName
          },
          transferredBy: {
            emp_id: loggedInUser,
            emp_name: req.user.emp_name || loggedInUser
          },
          details: results
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Bulk transfer failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while bulk transferring cases",
      error: error.message
    });
  }
};


const getAllCallTypes = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool.query(
      `SELECT callType_id, callType 
       FROM calltype 
       ORDER BY callType ASC`
    );

    if (rows.length === 0) {
      infoLog(endpoint, "No call types found - returning empty array");
      
      return res.status(200).json({
        success: true,
        message: "No call types found",
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} call types`);

    res.status(200).json({
      success: true,
      message: "Call types retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all call types failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching call types",
      error: error.message
    });
  }
};

const getAllCallModes = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool.query(
      `SELECT callMode_id, callMode 
       FROM callmode 
       ORDER BY callMode ASC`
    );

    if (rows.length === 0) {
      infoLog(endpoint, "No call modes found - returning empty array");
      
      return res.status(200).json({
        success: true,
        message: "No call modes found",
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} call modes`);

    res.status(200).json({
      success: true,
      message: "Call modes retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all call modes failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching call modes",
      error: error.message
    });
  }
};

const getAllAribaEmp = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool.query(
      `SELECT 
        emp_id,
        emp_name,
        role_name,
        active_status,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
      FROM roles
      WHERE active_status = 1 
      ORDER BY emp_name ASC`
    );

    // Check if employees exist
    if (rows.length === 0) {
      infoLog(endpoint, "No active employees found in roles table");
      
      return res.status(200).json({
        success: true,
        message: "No active employees found",
        count: 0,
        data: []
      });
    }

    // Format the response
    const formattedData = rows.map(emp => ({
      emp_id: emp.emp_id,
      emp_name: emp.emp_name,
      role: emp.role_name,
      active_status: emp.active_status,
      status: 'Active',
      created_at: emp.created_at,
      updated_at: emp.updated_at
    }));

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${formattedData.length} active employees from roles table`);

    res.status(200).json({
      success: true,
      message: "Active employees retrieved successfully",
      count: formattedData.length,
      data: formattedData
    });

  } catch (error) {
    errorLog(endpoint, `Get all Ariba employees failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error while fetching employees",
      error: error.message
    });
  }
};



module.exports = {
  getAllClients,
  getAllEmployees,
  getLatestCaseDetails,
  getCaseHistory,
  getLoggedCalls,
  createCase,
  updateCase,
  transferCase,
  bulkTransferCases,
  generateCaseId,
  getAllCallTypes,
  getAllCallModes,
  getAllAribaEmp
};
