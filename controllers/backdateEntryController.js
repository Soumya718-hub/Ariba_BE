const { pool, pool1 } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

const {
  generateCaseId,
  calculateExpiryDate,
  generateBackdatedCaseId 
} = require("../helpers/helper");

// ==================== SUPER ADMIN APIS - DIRECT INSERT (NO APPROVAL) ====================

// Super Admin creates backdated entry directly (no approval)
const superAdminCreateBackdated = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const {
      selectedDate,      // Backdated timestamp
      username,          // User to whom this entry belongs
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
      remarksInternal,
      caseId            // Optional - for updating existing case
    } = req.body;

    // Validation
    if (!selectedDate || !username || !clientId || !name || !callType || !callMode || !priority || !status) {
      errorLog(endpoint, "Required fields missing for backdated entry");

      return res.status(400).json({
        success: false,
        message: "Required fields are missing",
        required: ["selectedDate", "username", "clientId", "name", "callType", "callMode", "priority", "status"]
      });
    }

    let finalPoSubtype = null;

    if (callType === "PO") {
      if (!poSubtype) {
        errorLog(endpoint, "PO subtype missing when CallType is PO for backdated entry");

        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }

      finalPoSubtype = poSubtype;
    }

    const loggedInUser = req.user.emp_id; // Super Admin

    // Verify target user exists and is active
    const [userRows] = await pool.query(
      `SELECT emp_id, emp_name FROM master.emp WHERE emp_id = ? AND status = 1`,
      [username]
    );

    if (userRows.length === 0) {
      errorLog(endpoint, `Invalid or inactive target user for backdated entry: ${username}`);

      return res.status(400).json({
        success: false,
        message: "Invalid or inactive user"
      });
    }

    // Get client details
    const [clientRows] = await pool.query(
      `SELECT Client_shortForm, ClientName FROM clients WHERE ClientID = ?`,
      [clientId]
    );

    if (clientRows.length === 0) {
      errorLog(endpoint, `Invalid client ID for backdated entry: ${clientId}`);

      return res.status(400).json({
        success: false,
        message: "Invalid client ID"
      });
    }

    const clientShortName = clientRows[0].Client_shortForm;

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      let finalCaseId = caseId;
      const expiryDate = calculateExpiryDate(followUpDate);

      // If it's a new case (no caseId provided)
      if (caseId === null || caseId == undefined) {
        // Generate new case ID
        finalCaseId = await generateCaseId(clientShortName);

        // Insert into cases table with backdated timestamp
        await connection.query(
          `INSERT INTO cases (
            CaseID, ClientID, CreatedBy, CurrentStatus, CurrentOwner, 
            LastUpdatedBy, LastFollowUpDate, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            finalCaseId,
            clientId,
            username, // The intended user as creator
            status,
            forwardedTo || username,
            loggedInUser, // Super Admin who created this
            followUpDate,
            selectedDate // Backdated creation date
          ]
        );
      } else {
        // Update existing case with new owner/status if needed
        await connection.query(
          `UPDATE cases 
           SET CurrentStatus = ?, 
               CurrentOwner = ?, 
               LastUpdatedBy = ?,
               LastFollowUpDate = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE CaseID = ?`,
          [
            status,
            forwardedTo || username,
            loggedInUser,
            followUpDate,
            finalCaseId
          ]
        );
      }

      // Insert into calllogs with backdated timestamp
      const [result] = await connection.query(
        `INSERT INTO calllogs (
          CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
          CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          finalCaseId,
          forwardedTo || null,
          username, // The intended user as modifier
          name,
          callType,
          finalPoSubtype,
          callMode,
          priority,
          status,
          followUpDate,
          expiryDate,
          remarksBuyer,
          remarksInternal,
          selectedDate // Backdated log timestamp
        ]
      );

      await connection.commit();
      connection.release();

      // Success Log
      const actionType = caseId ? "updated with backdated entry" : "created as backdated";
      infoLog(endpoint, `Case ${finalCaseId} ${actionType} with date ${selectedDate}`);

      // Prepare response message
      let message = caseId ? "Case updated with backdated entry" : "New backdated case created";

      res.status(201).json({
        success: true,
        message: message,
        data: {
          caseId: finalCaseId,
          logId: result.insertId,
          intendedUser: {
            emp_id: username,
            emp_name: userRows[0].emp_name
          },
          backdatedDate: selectedDate,
          createdBy: loggedInUser, // Super Admin
          status: status,
          isNewCase: !caseId
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Super admin backdated entry failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// Super Admin modifies entry directly (no approval)
const superAdminModifyDirect = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;
    const {
      selectedDate,   // NEW
      username,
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

    if (!caseId) {
      errorLog(endpoint, "Case ID missing for super admin modification");

      return res.status(400).json({
        success: false,
        message: "Case ID is required"
      });
    }

    if (!selectedDate || !username) {
      errorLog(endpoint, "Selected date or username missing for super admin modification");

      return res.status(400).json({
        success: false,
        message: "selectedDate and username are required"
      });
    }

    const loggedInUser = req.user.emp_id; // Super Admin

    const [userRows] = await pool.query(
      `SELECT emp_id, emp_name FROM master.emp WHERE emp_id = ? AND status = 1`,
      [username]
    );

    if (userRows.length === 0) {
      errorLog(endpoint, `Invalid or inactive target user for modification: ${username}`);

      return res.status(400).json({
        success: false,
        message: "Invalid or inactive user"
      });
    }

    // Get current case details
    const [currentCaseRows] = await pool.query(
      `SELECT * FROM calllogs WHERE CaseID = ? ORDER BY created_at DESC LIMIT 1`,
      [caseId]
    );

    if (currentCaseRows.length === 0) {
      errorLog(endpoint, `Case not found for super admin modification: ${caseId}`);

      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    const currentCase = currentCaseRows[0];

    // Determine final CallType
    const finalCallType = callType || currentCase.CallType;

    let finalPoSubtype = null;

    if (finalCallType === "PO") {
      const subtypeToUse = poSubtype || currentCase.PO_subtype;

      if (!subtypeToUse) {
        errorLog(endpoint, `PO subtype missing for case ${caseId} during super admin modification`);

        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }

      finalPoSubtype = subtypeToUse;
    }

    // Calculate expiry date
    const expiryDate = calculateExpiryDate(followUpDate || currentCase.FollowUpDate);

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Update cases table
      await connection.query(
        `UPDATE cases 
         SET CurrentStatus = ?, 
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

      // Insert new record into calllogs
      const [result] = await connection.query(
        `INSERT INTO calllogs (
          CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
          CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          caseId,
          forwardedTo || currentCase.ForwardedToUserID,
          username, // Super Admin as modifier
          name || currentCase.BuyerSupplierName,
          callType || currentCase.CallType,
          finalPoSubtype,
          callMode || currentCase.CallMode,
          priority || currentCase.Priority,
          status || currentCase.Status,
          followUpDate || currentCase.FollowUpDate,
          expiryDate,
          remarksBuyer || currentCase.RemarksBuyerSupplier,
          remarksInternal || currentCase.RemarksInternal,
          selectedDate
        ]
      );

      await connection.commit();
      connection.release();

      // Success Log
      infoLog(endpoint, `Case ${caseId} modified by super admin with backdated date ${selectedDate}`);

      res.status(200).json({
        success: true,
        message: "Case modified successfully",
        data: {
          caseId: caseId,
          logId: result.insertId,
          modifiedBy: loggedInUser,
          status: status || currentCase.Status
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Super admin modification failed for case ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// Super Admin archives entry directly (no approval)
const superAdminArchiveDirect = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;
    const { remarks } = req.body;

    if (!caseId || !remarks) {
      errorLog(endpoint, "Case ID or remarks missing for archive operation");

      return res.status(400).json({
        success: false,
        message: "Case ID and remarks are required"
      });
    }

    const loggedInUser = req.user.emp_id; // Super Admin

    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Archive call logs
      await connection.query(
        `UPDATE calllogs SET IsArchived = 1, updated_at = CURRENT_TIMESTAMP WHERE CaseID = ?`,
        [caseId]
      );

      // Update case status
      await connection.query(
        `UPDATE cases 
         SET CurrentStatus = 'Archived',
             LastUpdatedBy = ?,
             updated_at = CURRENT_TIMESTAMP 
         WHERE CaseID = ?`,
        [loggedInUser, caseId]
      );

      // Add archive remark to calllogs 
      const [currentCase] = await pool.query(
        `SELECT * FROM calllogs WHERE CaseID = ? ORDER BY created_at DESC LIMIT 1`,
        [caseId]
      );

      if (currentCase.length > 0) {
        await connection.query(
          `INSERT INTO calllogs (
            CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
            CallType, CallMode, Priority, Status, FollowUpDate,
            ExpiryDate, RemarksBuyerSupplier, RemarksInternal, ArchiveRemarks, IsArchived
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            caseId,
            currentCase[0].ForwardedToUserID,
            loggedInUser,
            currentCase[0].BuyerSupplierName,
            currentCase[0].CallType,
            currentCase[0].CallMode,
            currentCase[0].Priority,
            'Archived',
            currentCase[0].FollowUpDate,
            currentCase[0].ExpiryDate,
            currentCase[0].RemarksBuyerSupplier,
            currentCase[0].RemarksInternal,
            remarks,
            1
          ]
        );
      }

      await connection.commit();
      connection.release();

      // Success Log
      infoLog(endpoint, `Case ${caseId} archived successfully`);

      res.status(200).json({
        success: true,
        message: "Case archived successfully",
        data: {
          caseId: caseId,
          archivedBy: loggedInUser,
          remarks: remarks
        }
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Archive operation failed for case ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
// Admin raises backdated entry request
const adminRaiseBackdatedRequest = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const {
      selectedDate,
      username,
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
      remarksInternal,
      requestRemarks
    } = req.body;

    // Validation
    if (!selectedDate || !username || !clientId || !name || !callType || !callMode || !priority || !status || !requestRemarks) {
      errorLog(endpoint, "Required fields missing for admin backdated request");

      return res.status(400).json({
        success: false,
        message: "All fields including request remarks are required"
      });
    }

    const loggedInUser = req.user.emp_id; // Admin

    // Verify target user exists
    const [userRows] = await pool.query(
      `SELECT emp_id, emp_name FROM master.emp WHERE emp_id = ? AND status = 1`,
      [username]
    );

    if (userRows.length === 0) {
      errorLog(endpoint, `Invalid or inactive target user for backdated request: ${username}`);

      return res.status(400).json({
        success: false,
        message: "Invalid or inactive user"
      });
    }

    // Get client details
    const [clientRows] = await pool.query(
      `SELECT Client_shortForm, ClientName FROM clients WHERE ClientID = ?`,
      [clientId]
    );

    if (clientRows.length === 0) {
      errorLog(endpoint, `Invalid client ID for backdated request: ${clientId}`);

      return res.status(400).json({
        success: false,
        message: "Invalid client ID"
      });
    }

    // ✅ Generate case ID using BACKDATED helper (checks both cases and pending requests)
    const caseId = await generateBackdatedCaseId(clientRows[0].Client_shortForm);

    // Handle PO subtype
    let finalPoSubtype = null;
    if (callType === "PO") {
      if (!poSubtype) {
        errorLog(endpoint, "PO subtype missing when CallType is PO for backdated request");

        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }
      finalPoSubtype = poSubtype;
    }

    // Prepare request data
    const requestData = {
      type: 'CREATE',
      intendedUser: {
        emp_id: username,
        emp_name: userRows[0].emp_name
      },
      selectedDate: selectedDate,
      requestedBy: loggedInUser,
      requestedAt: new Date().toISOString(),
      caseData: {
        caseId: caseId,
        clientId,
        clientName: clientRows[0].ClientName,
        name,
        callType,
        poSubtype: finalPoSubtype,
        callMode,
        priority,
        forwardedTo: forwardedTo || null,
        status,
        followUpDate,
        remarksBuyer,
        remarksInternal
      }
    };

    // Insert into backdatedrequests table
    const [result] = await pool.query(
      `INSERT INTO backdatedrequests (
        AdminUserID, 
        RequestType, 
        CaseID, 
        RequestData, 
        RequestRemark,
        Status
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        loggedInUser,
        'Backdated_Create',  // ✅ Use exact enum value
        caseId,
        JSON.stringify(requestData),
        requestRemarks,
        'Pending'  // ✅ Use exact enum value
      ]
    );

    // Success Log
    infoLog(endpoint, `Backdated request submitted for case ${caseId} with request ID ${result.insertId}`);

    res.status(201).json({
      success: true,
      message: "Backdated request submitted for approval",
      data: {
        requestId: result.insertId,
        caseId: caseId,
        intendedUser: {
          emp_id: username,
          emp_name: userRows[0].emp_name
        },
        requestRemark: requestRemarks,
        status: 'Pending',
        requestType: 'CREATE'
      }
    });

  } catch (error) {
    errorLog(endpoint, `Admin raise backdated request failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// Admin raises modify request
const adminRaiseModifyRequest = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;
    const {
      selectedDate,
      username,
      name,
      callType,
      poSubtype,
      callMode,
      priority,
      forwardedTo,
      status,
      followUpDate,
      remarksBuyer,
      remarksInternal,
      requestRemarks
    } = req.body;

    if (!caseId || !requestRemarks) {
      errorLog(endpoint, "Case ID or request remarks missing for modify request");

      return res.status(400).json({
        success: false,
        message: "Case ID and request remarks are required"
      });
    }

    if (!selectedDate || !username) {
      errorLog(endpoint, "Selected date or username missing for modify request");

      return res.status(400).json({
        success: false,
        message: "selectedDate and username are required"
      });
    }

    const loggedInUser = req.user.emp_id; // Admin

    // ✅ Check if there's already a PENDING request for this case
    const [existingRequest] = await pool.query(
      `SELECT RequestID, RequestType, Status, created_at 
       FROM backdatedrequests 
       WHERE CaseID = ? 
         AND Status = 'Pending'
         AND RequestType IN ('Backdated_Modify', 'Backdated_Create', 'Backdated_Archive')
       ORDER BY created_at DESC
       LIMIT 1`,
      [caseId]
    );

    if (existingRequest.length > 0) {
      const pendingRequest = existingRequest[0];
      // Extract nested ternary into independent statements
    let requestType;
    if (pendingRequest.RequestType === 'Backdated_Modify') {
        requestType = 'modification';
    } else if (pendingRequest.RequestType === 'Backdated_Create') {
        requestType = 'creation';
    } else {
        requestType = 'archive';
    }


      errorLog(endpoint, `Case ${caseId} already has a pending ${requestType} request (ID: ${pendingRequest.RequestID})`);

      return res.status(400).json({
        success: false,
        message: `This case already has a pending ${requestType} request. Please wait for it to be approved or rejected before submitting a new request.`,
        data: {
          existingRequestId: pendingRequest.RequestID,
          existingRequestType: pendingRequest.RequestType,
          existingRequestDate: pendingRequest.created_at
        }
      });
    }

    const [userRows] = await pool.query(
      `SELECT emp_id, emp_name FROM master.emp WHERE emp_id = ? AND status = 1`,
      [username]
    );

    if (userRows.length === 0) {
      errorLog(endpoint, `Invalid or inactive target user for modify request: ${username}`);

      return res.status(400).json({
        success: false,
        message: "Invalid or inactive user"
      });
    }

    // Get current case details
    const [currentCaseRows] = await pool.query(
      `SELECT * FROM calllogs WHERE CaseID = ? ORDER BY created_at DESC LIMIT 1`,
      [caseId]
    );

    if (currentCaseRows.length === 0) {
      errorLog(endpoint, `Case not found for modify request: ${caseId}`);

      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    const currentCase = currentCaseRows[0];

    // Determine final CallType
    const finalCallType = callType || currentCase.CallType;

    let finalPoSubtype = null;

    if (finalCallType === "PO") {
      const subtypeToUse = poSubtype || currentCase.PO_subtype;

      if (!subtypeToUse) {
        errorLog(endpoint, `PO subtype missing for case ${caseId} during modify request`);

        return res.status(400).json({
          success: false,
          message: "PO subtype is required when CallType is PO"
        });
      }

      finalPoSubtype = subtypeToUse;
    }

    // Prepare request data
    const requestData = {
      type: 'MODIFY',
      intendedUser: username,
      selectedDate: selectedDate,
      requestedBy: loggedInUser,
      requestedAt: new Date().toISOString(),
      modifications: {
        name: name || currentCase.BuyerSupplierName,
        callType: callType || currentCase.CallType,
        poSubtype: finalPoSubtype,
        callMode: callMode || currentCase.CallMode,
        priority: priority || currentCase.Priority,
        forwardedTo: forwardedTo || currentCase.ForwardedToUserID,
        status: status || currentCase.Status,
        followUpDate: followUpDate || currentCase.FollowUpDate,
        remarksBuyer: remarksBuyer || currentCase.RemarksBuyerSupplier,
        remarksInternal: remarksInternal || currentCase.RemarksInternal
      },
      originalData: {
        name: currentCase.BuyerSupplierName,
        callType: currentCase.CallType,
        poSubtype: currentCase.PO_subtype,
        callMode: currentCase.CallMode,
        priority: currentCase.Priority,
        forwardedTo: currentCase.ForwardedToUserID,
        status: currentCase.Status,
        followUpDate: currentCase.FollowUpDate,
        remarksBuyer: currentCase.RemarksBuyerSupplier,
        remarksInternal: currentCase.RemarksInternal
      }
    };

    // Insert request
    const [result] = await pool.query(
      `INSERT INTO backdatedrequests (
        AdminUserID, RequestType, CaseID, RequestData, RequestRemark, Status
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [loggedInUser, 'Backdated_Modify', caseId, JSON.stringify(requestData), requestRemarks, 'Pending']
    );

    // Success Log
    infoLog(endpoint, `Modify request submitted for case ${caseId} with request ID ${result.insertId}`);

    res.status(201).json({
      success: true,
      message: "Modification request submitted for approval",
      data: {
        requestId: result.insertId,
        caseId: caseId,
        status: 'PENDING',
        requestType: 'MODIFY'
      }
    });

  } catch (error) {
    errorLog(endpoint, `Admin raise modify request failed for case ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// Admin raises archive request
const adminRaiseArchiveRequest = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;
    const { requestRemarks } = req.body;

    if (!caseId || !requestRemarks) {
      errorLog(endpoint, "Case ID or request remarks missing for archive request");

      return res.status(400).json({
        success: false,
        message: "Case ID and request remarks are required"
      });
    }

    const loggedInUser = req.user.emp_id; // Admin

    // ✅ Check if there's already a PENDING request for this case (ANY type)
    const [existingRequest] = await pool.query(
      `SELECT RequestID, RequestType, Status, created_at 
       FROM backdatedrequests 
       WHERE CaseID = ? 
         AND Status = 'Pending'
         AND RequestType IN ('Backdated_Modify', 'Backdated_Create', 'Backdated_Archive')
       ORDER BY created_at DESC
       LIMIT 1`,
      [caseId]
    );

    if (existingRequest.length > 0) {
      const pendingRequest = existingRequest[0];
      let requestTypeText = '';

      switch (pendingRequest.RequestType) {
        case 'Backdated_Modify':
          requestTypeText = 'modification';
          break;
        case 'Backdated_Create':
          requestTypeText = 'creation';
          break;
        case 'Backdated_Archive':
          requestTypeText = 'archive';
          break;
        default:
          requestTypeText = 'request';
      }

      errorLog(endpoint, `Case ${caseId} already has a pending ${requestTypeText} request (ID: ${pendingRequest.RequestID})`);

      return res.status(400).json({
        success: false,
        ssage: `A ${requestTypeText} request is already pending for this case.`,
        data: {
          existingRequestId: pendingRequest.RequestID,
          existingRequestType: pendingRequest.RequestType,
          existingRequestDate: pendingRequest.created_at
        }
      });
    }

    // Get current case details
    const [currentCaseRows] = await pool.query(
      `SELECT * FROM calllogs WHERE CaseID = ? ORDER BY created_at DESC LIMIT 1`,
      [caseId]
    );

    if (currentCaseRows.length === 0) {
      errorLog(endpoint, `Case not found for archive request: ${caseId}`);

      return res.status(404).json({
        success: false,
        message: "Case not found"
      });
    }

    const requestData = {
      type: 'ARCHIVE',
      requestedBy: loggedInUser,
      requestedAt: new Date().toISOString(),
      caseId: caseId,
      currentStatus: currentCaseRows[0].Status
    };

    const [result] = await pool.query(
      `INSERT INTO backdatedrequests (
        AdminUserID, RequestType, CaseID, RequestData, RequestRemark, Status
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [loggedInUser, 'Backdated_Archive', caseId, JSON.stringify(requestData), requestRemarks, 'Pending']
    );

    // Success Log
    infoLog(endpoint, `Archive request submitted for case ${caseId} with request ID ${result.insertId}`);

    res.status(201).json({
      success: true,
      message: "Archive request submitted for approval",
      data: {
        requestId: result.insertId,
        caseId: caseId,
        status: 'Pending',
        requestType: 'ARCHIVE'
      }
    });

  } catch (error) {
    errorLog(endpoint, `Admin raise archive request failed for case ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
//super admin get all requests
const getAllRequests = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const query = `
      SELECT 
        br.RequestID,
        br.RequestType,
        br.CaseID,
        br.Status,
        br.created_at,
        br.RequestRemark,
        br.RejectRemark,
        a.emp_name as AdminName,
        r.emp_name as ResolverName,
        br.ResolvedDate,
        br.RequestData
      FROM backdatedrequests br
      LEFT JOIN master.emp a ON br.AdminUserID = a.emp_id
      LEFT JOIN master.emp r ON br.ResolvedBy = r.emp_id
      ORDER BY br.created_at DESC
    `;

    const [rows] = await pool.query(query);

    if (rows.length === 0) {
      infoLog(endpoint, "No backdated requests found - returning empty array");

      return res.status(200).json({
        success: true,
        data: []
      });
    }

    // Process each row
    const requests = rows.map(row => {
      const requestData = row.RequestData || {};

      let selectedDate = null;
      let intendedUser = null;
      let remarksBuyer = null;
      let remarksInternal = null;

      if (row.RequestType === 'Backdated_Create' || row.RequestType === 'BACKDATED_CREATE') {
        selectedDate = requestData.selectedDate || null;
        intendedUser = requestData.intendedUser || null;
        // ✅ Extract from caseData properly
        remarksBuyer = requestData.caseData?.remarksBuyer || null;
        remarksInternal = requestData.caseData?.remarksInternal || null;
      }
      else if (row.RequestType === 'Backdated_Modify' || row.RequestType === 'BACKDATED_MODIFY') {
        selectedDate = requestData.selectedDate || null;
        intendedUser = requestData.intendedUser || null;
        remarksBuyer = requestData.modifications?.remarksBuyer || null;
        remarksInternal = requestData.modifications?.remarksInternal || null;
      }
      else if (row.RequestType === 'Backdated_Archive' || row.RequestType === 'BACKDATED_ARCHIVE') {
        selectedDate = requestData.selectedDate || null;
      
      }

      return {
        RequestID: row.RequestID,
        RequestType: row.RequestType,
        CaseID: row.CaseID,
        Status: row.Status,
        RequestDate: selectedDate,
        created_at: row.created_at,
        AdminName: row.AdminName,
        ResolverName: row.ResolverName,
        ResolvedDate: row.ResolvedDate,
        IntendedUser: intendedUser,
        remarks: {
          requestRemark: row.RequestRemark,
          buyerRemark: remarksBuyer,
          internalRemark: remarksInternal,
          rejectRemark: row.RejectRemark
        }
      };
    });

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${requests.length} backdated requests`);

    res.status(200).json({
      success: true,
      data: requests
    });

  } catch (error) {
    errorLog(endpoint, `Get all requests failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
//superadmin approve or reject 
// Helper function to format date for MySQL DATE column for processAdminRequest controller  
const formatDateForMySQL = (dateValue) => {
  if (!dateValue) return null;
  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return dateValue;
  }
  const date = new Date(dateValue);
  if (Number.isNaN()(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Helper function to get intended user ID for processAdminRequest controller  
const getIntendedUserId = (requestData) => {
  return requestData.intendedUser?.emp_id || requestData.intendedUser;
};

// Helper function to process CREATE request approval
const processCreateApproval = async (connection, request, requestData, loggedInUser, endpoint, requestId) => {
  if (!requestData.caseData) {
    errorLog(endpoint, `Missing case data in create request ${requestId}`);
    throw new Error("Missing case data in request");
  }

  const createdDate = formatDateForMySQL(requestData.selectedDate);
  const followUpDate = formatDateForMySQL(requestData.caseData.followUpDate);
  const intendedUserId = getIntendedUserId(requestData);

  // Create new case
  await connection.query(
    `INSERT INTO cases (
      CaseID, ClientID, CreatedBy, CurrentStatus, CurrentOwner, 
      LastUpdatedBy, LastFollowUpDate, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      request.CaseID,
      requestData.caseData.clientId,
      intendedUserId,
      requestData.caseData.status,
      requestData.caseData.forwardedTo || intendedUserId,
      loggedInUser,
      followUpDate,
      createdDate || new Date()
    ]
  );

  // Create call log
  const expiryDate = calculateExpiryDate(requestData.caseData.followUpDate);
  const formattedExpiryDate = expiryDate ? formatDateForMySQL(expiryDate) : null;

  await connection.query(
    `INSERT INTO calllogs (
      CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
      CallType, CallMode, Priority, Status, FollowUpDate,
      ExpiryDate, RemarksBuyerSupplier, RemarksInternal, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      request.CaseID,
      requestData.caseData.forwardedTo,
      intendedUserId,
      requestData.caseData.name,
      requestData.caseData.callType,
      requestData.caseData.callMode,
      requestData.caseData.priority,
      requestData.caseData.status,
      followUpDate,
      formattedExpiryDate,
      requestData.caseData.remarksBuyer,
      requestData.caseData.remarksInternal,
      createdDate || new Date()
    ]
  );

  infoLog(endpoint, `Create request ${requestId} approved - Case ${request.CaseID} created`);
};

// Helper function to process MODIFY request approval for processAdminRequest controller  
const processModifyApproval = async (connection, request, requestData, loggedInUser, endpoint, requestId) => {
  if (!requestData.modifications) {
    errorLog(endpoint, `Missing modifications data in modify request ${requestId}`);
    throw new Error("Missing modifications data in request");
  }

  const followUpDate = formatDateForMySQL(requestData.modifications.followUpDate);
  const selectedDate = formatDateForMySQL(requestData.selectedDate);
  const intendedUserId = getIntendedUserId(requestData);

  // Update cases table
  await connection.query(
    `UPDATE cases 
     SET CurrentStatus = ?, 
         CurrentOwner = ?, 
         LastUpdatedBy = ?,
         LastFollowUpDate = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE CaseID = ?`,
    [
      requestData.modifications.status,
      requestData.modifications.forwardedTo || intendedUserId,
      loggedInUser,
      followUpDate,
      request.CaseID
    ]
  );

  // Add new call log with modification
  const expiryDate = calculateExpiryDate(requestData.modifications.followUpDate);
  const formattedExpiryDate = expiryDate ? formatDateForMySQL(expiryDate) : null;

  await connection.query(
    `INSERT INTO calllogs (
      CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
      CallType, CallMode, Priority, Status, FollowUpDate,
      ExpiryDate, RemarksBuyerSupplier, RemarksInternal, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      request.CaseID,
      requestData.modifications.forwardedTo,
      intendedUserId,
      requestData.modifications.name,
      requestData.modifications.callType,
      requestData.modifications.callMode,
      requestData.modifications.priority,
      requestData.modifications.status,
      followUpDate,
      formattedExpiryDate,
      requestData.modifications.remarksBuyer,
      requestData.modifications.remarksInternal,
      selectedDate || new Date()
    ]
  );

  infoLog(endpoint, `Modify request ${requestId} approved - Case ${request.CaseID} updated`);
};

// Helper function to process ARCHIVE request approval for processAdminRequest controller  
const processArchiveApproval = async (connection, request, requestData, loggedInUser, endpoint, requestId) => {
  const selectedDate = formatDateForMySQL(requestData.selectedDate);

  // Archive the case
  await connection.query(
    `UPDATE calllogs SET IsArchived = 1 WHERE CaseID = ?`,
    [request.CaseID]
  );

  await connection.query(
    `UPDATE cases SET CurrentStatus = 'Archived', LastUpdatedBy = ? WHERE CaseID = ?`,
    [loggedInUser, request.CaseID]
  );

  // Get current case details for archive log
  const [currentCase] = await connection.query(
    `SELECT * FROM calllogs WHERE CaseID = ? ORDER BY created_at DESC LIMIT 1`,
    [request.CaseID]
  );

  if (currentCase.length > 0) {
    await connection.query(
      `INSERT INTO calllogs (
        CaseID, ForwardedToUserID, ModifiedBy, BuyerSupplierName,
        CallType, CallMode, Priority, Status, FollowUpDate,
        ExpiryDate, RemarksBuyerSupplier, RemarksInternal, ArchiveRemarks, IsArchived, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        request.CaseID,
        currentCase[0].ForwardedToUserID,
        loggedInUser,
        currentCase[0].BuyerSupplierName,
        currentCase[0].CallType,
        currentCase[0].CallMode,
        currentCase[0].Priority,
        'Archived',
        currentCase[0].FollowUpDate,
        currentCase[0].ExpiryDate,
        currentCase[0].RemarksBuyerSupplier,
        currentCase[0].RemarksInternal,
        request.RequestRemark,
        1,
        selectedDate || new Date()
      ]
    );
  }

  infoLog(endpoint, `Archive request ${requestId} approved - Case ${request.CaseID} archived`);
};

// Helper function to validate request for processAdminRequest controller  
const validateRequest = (requestId, action, remarks, endpoint) => {
  if (!requestId || !action || !['APPROVED', 'REJECTED'].includes(action)) {
    errorLog(endpoint, `Invalid request processing attempt - RequestID: ${requestId}, Action: ${action}`);
    return { valid: false, status: 400, message: "Valid request ID and action (APPROVED/REJECTED) required" };
  }

  if (action === 'REJECTED' && !remarks) {
    errorLog(endpoint, `Rejection remarks missing for request ${requestId}`);
    return { valid: false, status: 400, message: "Remarks are required for rejection" };
  }

  return { valid: true };
};

// Helper function to get and validate pending request for processAdminRequest controller  
const getPendingRequest = async (requestId, endpoint) => {
  const [requestRows] = await pool.query(
    `SELECT * FROM backdatedrequests WHERE RequestID = ? AND Status = 'PENDING'`,
    [requestId]
  );

  if (requestRows.length === 0) {
    errorLog(endpoint, `Pending request not found for processing: ${requestId}`);
    return { found: false, status: 404, message: "Pending request not found" };
  }

  return { found: true, request: requestRows[0] };
};

// Helper function to update request status for processAdminRequest controller  
const updateRequestStatus = async (connection, requestId, action, loggedInUser, remarks) => {
  await connection.query(
    `UPDATE backdatedrequests 
     SET Status = ?, ResolvedBy = ?, RejectRemark = ?, ResolvedDate = CURRENT_TIMESTAMP
     WHERE RequestID = ?`,
    [action, loggedInUser, remarks || null, requestId]
  );
};

// Main refactored function
const processAdminRequest = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { requestId } = req.params;
    const { action, remarks } = req.body;

    // Validate request
    const validation = validateRequest(requestId, action, remarks, endpoint);
    if (!validation.valid) {
      return res.status(validation.status).json({
        success: false,
        message: validation.message
      });
    }

    const loggedInUser = req.user.emp_id;

    // Get pending request
    const pendingRequestResult = await getPendingRequest(requestId, endpoint);
    if (!pendingRequestResult.found) {
      return res.status(pendingRequestResult.status).json({
        success: false,
        message: pendingRequestResult.message
      });
    }

    const request = pendingRequestResult.request;
    const requestData = request.RequestData || {};

    // Start transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // Process APPROVED action
      if (action === 'APPROVED') {
        infoLog(endpoint, `Processing APPROVAL for request ${requestId} of type ${request.RequestType}`);

        const requestTypeHandlers = {
          'Backdated_Create': () => processCreateApproval(connection, request, requestData, loggedInUser, endpoint, requestId),
          'Backdated_Modify': () => processModifyApproval(connection, request, requestData, loggedInUser, endpoint, requestId),
          'Backdated_Archive': () => processArchiveApproval(connection, request, requestData, loggedInUser, endpoint, requestId)
        };

        const handler = requestTypeHandlers[request.RequestType];
        if (handler) {
          await handler();
        }
      } else {
        // REJECTED action
        infoLog(endpoint, `Processing REJECTION for request ${requestId} with remarks: ${remarks}`);
      }

      // Update request status
      await updateRequestStatus(connection, requestId, action, loggedInUser, remarks);

      await connection.commit();
      connection.release();

      infoLog(endpoint, `Request ${requestId} ${action.toLowerCase()} successfully by super admin`);

      res.status(200).json({
        success: true,
        message: `Request ${action.toLowerCase()} successfully`
      });

    } catch (error) {
      await connection.rollback();
      connection.release();
      errorLog(endpoint, `Error processing request ${requestId}: ${error.message}`);
      throw error;
    }

  } catch (error) {
    errorLog(endpoint, `Process admin request failed for request ${req.params.requestId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
const getAllLatestCases = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
  const query = `
  SELECT 
    cl.LogID,
    cl.CaseID,
    cs.ClientID,
    c.ClientName,
    cl.ForwardedToUserID,
    cl.BuyerSupplierName as name,
    cl.CallType,
    cl.PO_subtype,
    cl.CallMode,
    cl.Priority,
    cl.Status,
    cl.RemarksBuyerSupplier,
    cl.RemarksInternal,
    CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name,
    CONCAT(m.emp_name, ' (', m.emp_id, ')') as modified_by_name,
    cs.CurrentOwner,
    CONCAT(co.emp_name, ' (', co.emp_id, ')') as current_owner_name,
    DATE_FORMAT(cl.created_at, '%Y-%m-%d') as LogDate,
    cl.FollowUpDate,
    cl.ExpiryDate,
    cl.IsArchived,
    CASE 
      WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) <= 2 
           AND DATEDIFF(cl.ExpiryDate, CURDATE()) >= 0 THEN 'warning'
      WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) < 0 THEN 'overdue'
      ELSE 'normal'
    END as highlight_status,
    -- Change this line: Use LogID instead of created_at
    ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.LogID DESC) as rn
  FROM calllogs cl
  JOIN cases cs ON cl.CaseID = cs.CaseID
  JOIN clients c ON cs.ClientID = c.ClientID
  LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
  LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
  LEFT JOIN master.emp co ON cs.CurrentOwner = co.emp_id
  WHERE cl.IsArchived = 0
`;
    // This subquery ensures we only get the latest entry per case
    const finalQuery = `SELECT * FROM (${query}) as t WHERE t.rn = 1 ORDER BY t.LogDate DESC`;

    const [rows] = await pool.query(finalQuery);

    // Check if cases exist
    if (rows.length === 0) {
      infoLog(endpoint, "No latest cases found - returning empty array");

      return res.status(200).json({
        success: true,
        count: 0,
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} latest cases`);

    res.status(200).json({
      success: true,
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all latest cases failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
//superadmin get all the archived cases
const getArchivedCases = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const startDate = req.query.startDate || req.body?.startDate;
    const endDate = req.query.endDate || req.body?.endDate;

    // First get the latest LogID for each archived case
    let query = `
      SELECT
        cl.*,
        CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name,
        CONCAT(m.emp_name, ' (', m.emp_id, ')') as modified_by_name,
        DATE_FORMAT(cl.FollowUpDate, '%Y-%m-%d') as FollowUpDate,
        DATE_FORMAT(cl.ExpiryDate, '%Y-%m-%d') as ExpiryDate,
        DATE_FORMAT(cl.created_at, '%Y-%m-%d %H:%i:%s') as archived_date,
        c.ClientID,
        cli.ClientName,
        c.CreatedBy,
        CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
        c.CurrentOwner,
        CONCAT(co.emp_name, ' (', co.emp_id, ')') as current_owner_name
      FROM calllogs cl
      JOIN (
        SELECT MAX(LogID) as LogID
        FROM calllogs
        WHERE IsArchived = 1
        GROUP BY CaseID
      ) latest ON cl.LogID = latest.LogID
      JOIN cases c ON cl.CaseID = c.CaseID
      JOIN clients cli ON c.ClientID = cli.ClientID
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
      LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
      LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
      WHERE 1=1
    `;

    const params = [];

    // Add date range filter if provided
    if (startDate && endDate) {
      query += ` AND DATE(cl.created_at) BETWEEN ? AND ?`;
      params.push(startDate, endDate);
    }

    // Order by most recently archived first
    query += ` ORDER BY cl.created_at DESC`;

    const [rows] = await pool.query(query, params);

    // If no data found
    if (rows.length === 0) {
      let filterMessage = '';
      if (startDate && endDate) {
        filterMessage = ` for date range ${startDate} to ${endDate}`;
      }
      infoLog(endpoint, `No archived cases found${filterMessage} - returning empty array`);

      return res.status(200).json({
        success: true,
        message: "No archived cases found for the selected date range",
        count: 0,
        data: []
      });
    }

    // Success Log with filter info
    let filterInfo = '';
    if (startDate && endDate) {
      filterInfo = ` for date range ${startDate} to ${endDate}`;
    }
    infoLog(endpoint, `Successfully retrieved ${rows.length} archived cases${filterInfo}`);

    res.status(200).json({
      success: true,
      message: "Archived cases retrieved successfully",
      count: rows.length,
      filters: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get archived cases failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching archived cases",
      error: error.message
    });
  }
};

//superadmin to get the history of the particular archived case
const getArchivedcasehistory = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;

    if (!caseId) {
      errorLog(endpoint, "Case ID missing for archived case history");

      return res.status(400).json({
        success: false,
        message: "Case ID is required"
      });
    }

    // Get all call logs for this case (including all columns)
    const [callLogs] = await pool.query(
      `SELECT 
        cl.LogID,
        cl.CaseID,
        cl.ForwardedToUserID,
        CONCAT(f.emp_name, ' (', f.emp_id, ')') as forwarded_to_name,
        cl.ModifiedBy,
        CONCAT(m.emp_name, ' (', m.emp_id, ')') as modified_by_name,
        cl.BuyerSupplierName as name,
        cl.CallType,
        cl.PO_subtype,
        cl.CallMode,
        cl.Priority,
        cl.Status,
        DATE_FORMAT(cl.FollowUpDate, '%Y-%m-%d') as FollowUpDate,
        DATE_FORMAT(cl.ExpiryDate, '%Y-%m-%d') as ExpiryDate,
        cl.RemarksBuyerSupplier,
        cl.RemarksInternal,
        cl.IsArchived,
        DATE_FORMAT(cl.created_at, '%Y-%m-%d %H:%i:%s') as activity_date,
        c.ClientID,
        cli.ClientName,
        c.CreatedBy,
        CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
        c.CurrentOwner,
        CONCAT(co.emp_name, ' (', co.emp_id, ')') as current_owner_name,
        c.CurrentStatus,
        c.LastUpdatedBy,
        c.LastFollowUpDate
      FROM calllogs cl
      JOIN cases c ON cl.CaseID = c.CaseID
      JOIN clients cli ON c.ClientID = cli.ClientID
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
      LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
      LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
      WHERE cl.CaseID = ?
      ORDER BY cl.created_at DESC`,
      [caseId]
    );

    if (callLogs.length === 0) {
      errorLog(endpoint, `No archived case history found for CaseID: ${caseId}`);

      return res.status(404).json({
        success: false,
        message: "No records found for this case"
      });
    }

    // Success Log
    const archivedCount = callLogs.filter(log => log.IsArchived === 1).length;
    infoLog(endpoint, `Successfully retrieved archived case history for CaseID: ${caseId} - Total activities: ${callLogs.length}, Archived entries: ${archivedCount}`);

    // Simple response with all data
    res.status(200).json({
      success: true,
      message: "Archived case history retrieved successfully",
      data: {
        case_info: {
          CaseID: callLogs[0].CaseID,
          ClientID: callLogs[0].ClientID,
          ClientName: callLogs[0].ClientName,
          CreatedBy: callLogs[0].CreatedBy,
          created_by_name: callLogs[0].created_by_name,
          CurrentOwner: callLogs[0].CurrentOwner,
          current_owner_name: callLogs[0].current_owner_name,
          CurrentStatus: callLogs[0].CurrentStatus
        },
        summary: {
          total_activities: callLogs.length,
          archived_entries: archivedCount,
          first_activity: callLogs[callLogs.length - 1]?.activity_date,
          last_activity: callLogs[0]?.activity_date
        },
        history: callLogs // All records with all columns
      }
    });

  } catch (error) {
    errorLog(endpoint, `Get archived case history failed for CaseID ${req.params.caseId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching archived case history",
      error: error.message
    });
  }
};

// Helper function to fetch request details from database for getBackdatedRequestDetails
const fetchRequestDetails = async (requestId) => {
  const [rows] = await pool.query(
    `SELECT 
      br.RequestID,
      br.AdminUserID,
      a.emp_name as AdminName,
      br.RequestType,
      br.CaseID,
      br.RequestData,
      br.Status,
      br.RequestDate,
      br.RequestRemark,
      br.RejectRemark,
      br.ResolvedBy,
      r.emp_name as ResolverName,
      br.ResolvedDate,
      DATE_FORMAT(br.created_at, '%Y-%m-%d %H:%i:%s') as created_at,
      DATE_FORMAT(br.updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
    FROM backdatedrequests br
    LEFT JOIN master.emp a ON br.AdminUserID = a.emp_id
    LEFT JOIN master.emp r ON br.ResolvedBy = r.emp_id
    WHERE br.RequestID = ?`,
    [requestId]
  );
  return rows;
};

// Helper function to parse request data for getBackdatedRequestDetails
const parseRequestData = (requestData, requestId, endpoint) => {
  if (!requestData) return {};
  try {
    return JSON.parse(requestData);
  } catch (e) {
    errorLog(endpoint, `Error parsing RequestData JSON for request ${requestId}: ${e.message}`);
    return { raw_data: requestData };
  }
};

// Helper function to build base response for getBackdatedRequestDetails
const buildBaseResponse = (request) => {
  return {
    requestId: request.RequestID,
    adminDetails: {
      emp_id: request.AdminUserID,
      name: request.AdminName
    },
    requestType: request.RequestType,
    caseId: request.CaseID,
    status: request.Status,
    requestDate: request.RequestDate,
    RequestRemark: request.RequestRemark,
    resolverDetails: request.ResolvedBy ? {
      emp_id: request.ResolvedBy,
      name: request.ResolverName
    } : null,
    resolvedDate: request.ResolvedDate,
    createdAt: request.created_at,
    updatedAt: request.updated_at
  };
};

// Helper function to fetch client details for CREATE request for getBackdatedRequestDetails
const fetchClientDetailsForCreate = async (requestData, requestId, endpoint) => {
  if (!requestData.caseData?.clientId) return null;
  
  try {
    const [clientRows] = await pool.query(
      `SELECT ClientID, ClientName, Client_shortForm FROM clients WHERE ClientID = ?`,
      [requestData.caseData.clientId]
    );
    return clientRows.length > 0 ? clientRows[0] : null;
  } catch (dbError) {
    errorLog(endpoint, `Could not fetch client details for request ${requestId}: ${dbError.message}`);
    return null;
  }
};

// Helper function to fetch client and case details for MODIFY request for getBackdatedRequestDetails
const fetchModifyRequestDetails = async (caseId, requestId, endpoint) => {
  try {
    // Fetch client details
    const [caseClientRows] = await pool.query(
      `SELECT c.ClientID, cli.ClientName, cli.Client_shortForm
       FROM cases c
       JOIN clients cli ON c.ClientID = cli.ClientID
       WHERE c.CaseID = ?`,
      [caseId]
    );

    // Fetch current case details
    const [caseRows] = await pool.query(
      `SELECT 
        c.CaseID,
        c.ClientID,
        cli.ClientName,
        c.CurrentStatus,
        c.CurrentOwner,
        co.emp_name as CurrentOwnerName,
        cl.BuyerSupplierName,
        cl.CallType,
        cl.PO_subtype,
        cl.CallMode,
        cl.Priority,
        cl.Status,
        cl.FollowUpDate,
        cl.ExpiryDate,
        cl.RemarksBuyerSupplier,
        cl.RemarksInternal
      FROM cases c
      JOIN clients cli ON c.ClientID = cli.ClientID
      LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
      LEFT JOIN calllogs cl ON c.CaseID = cl.CaseID
      WHERE c.CaseID = ?
      ORDER BY cl.created_at DESC
      LIMIT 1`,
      [caseId]
    );

    return {
      clientDetails: caseClientRows.length > 0 ? caseClientRows[0] : null,
      currentCaseDetails: caseRows.length > 0 ? caseRows[0] : null
    };
  } catch (dbError) {
    errorLog(endpoint, `Could not fetch case details for modify request ${requestId}: ${dbError.message}`);
    return { clientDetails: null, currentCaseDetails: null };
  }
};

// Helper function to fetch case details for ARCHIVE request for getBackdatedRequestDetails
const fetchArchiveRequestDetails = async (caseId, requestId, endpoint) => {
  try {
    const [caseRows] = await pool.query(
      `SELECT 
        c.CaseID,
        c.ClientID,
        cli.ClientName,
        c.CurrentStatus,
        c.CurrentOwner,
        co.emp_name as CurrentOwnerName,
        cl.BuyerSupplierName,
        cl.CallType,
        cl.PO_subtype,
        cl.CallMode,
        cl.Priority,
        cl.Status,
        cl.FollowUpDate,
        cl.ExpiryDate,
        cl.RemarksBuyerSupplier,
        cl.RemarksInternal
      FROM cases c
      JOIN clients cli ON c.ClientID = cli.ClientID
      LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
      LEFT JOIN calllogs cl ON c.CaseID = cl.CaseID
      WHERE c.CaseID = ?
      ORDER BY cl.created_at DESC
      LIMIT 1`,
      [caseId]
    );
    return caseRows.length > 0 ? caseRows[0] : null;
  } catch (dbError) {
    errorLog(endpoint, `Could not fetch case details for archive request ${requestId}: ${dbError.message}`);
    return null;
  }
};

// Helper function to get intended user ID for getBackdatedRequestDetails
const getIntendedUserIdFromRequest = (requestData) => {
  if (requestData.intendedUser?.emp_id) {
    return requestData.intendedUser.emp_id;
  }
  if (typeof requestData.intendedUser === 'string') {
    return requestData.intendedUser;
  }
  return null;
};

// Helper function to fetch intended user details for getBackdatedRequestDetails
const fetchIntendedUserDetails = async (intendedUserId, requestId, endpoint) => {
  if (!intendedUserId) return null;
  
  try {
    const [userRows] = await pool.query(
      `SELECT emp_id, emp_name, emp_email FROM master.emp WHERE emp_id = ?`,
      [intendedUserId]
    );
    return userRows.length > 0 ? userRows[0] : null;
  } catch (dbError) {
    errorLog(endpoint, `Could not fetch user details for request ${requestId}: ${dbError.message}`);
    return null;
  }
};

// Helper function to enrich response based on request type for getBackdatedRequestDetails
const enrichResponseByType = async (formattedResponse, request, requestData, requestId, endpoint) => {
  const requestType = request.RequestType;
  const isModifyRequest = requestType === 'Backdated_Modify' || requestType === 'BACKDATED_MODIFY';
  const isArchiveRequest = requestType === 'Backdated_Archive' || requestType === 'BACKDATED_ARCHIVE';

  if (isModifyRequest) {
    const { clientDetails, currentCaseDetails } = await fetchModifyRequestDetails(request.CaseID, requestId, endpoint);
    if (clientDetails) formattedResponse.clientDetails = clientDetails;
    if (currentCaseDetails) formattedResponse.currentCaseDetails = currentCaseDetails;
  } 
  else if (isArchiveRequest) {
    const caseDetails = await fetchArchiveRequestDetails(request.CaseID, requestId, endpoint);
    if (caseDetails) formattedResponse.caseDetails = caseDetails;
  }
};

// Main refactored function
const getBackdatedRequestDetails = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { requestId } = req.params;

    // Validate request ID
    if (!requestId) {
      errorLog(endpoint, "Request ID missing for backdated request details");
      return res.status(400).json({
        success: false,
        message: "Request ID is required"
      });
    }

    // Fetch request details
    const rows = await fetchRequestDetails(requestId);
    
    if (rows.length === 0) {
      errorLog(endpoint, `Backdated request not found with ID: ${requestId}`);
      return res.status(404).json({
        success: false,
        message: "Backdated request not found"
      });
    }

    const request = rows[0];
    
    // Parse request data
    const requestData = parseRequestData(request.RequestData, requestId, endpoint);
    
    // Build base response
    const formattedResponse = {
      ...buildBaseResponse(request),
      requestDetails: requestData
    };

    // Fetch and add client details for CREATE requests
    const clientDetails = await fetchClientDetailsForCreate(requestData, requestId, endpoint);
    if (clientDetails) {
      formattedResponse.clientDetails = clientDetails;
    }

    // Enrich response based on request type (MODIFY or ARCHIVE)
    await enrichResponseByType(formattedResponse, request, requestData, requestId, endpoint);

    // Fetch and add intended user details
    const intendedUserId = getIntendedUserIdFromRequest(requestData);
    const intendedUserDetails = await fetchIntendedUserDetails(intendedUserId, requestId, endpoint);
    if (intendedUserDetails) {
      formattedResponse.intendedUserDetails = intendedUserDetails;
    }

    // Success response
    infoLog(endpoint, `Successfully retrieved backdated request details for RequestID: ${requestId}, Type: ${request.RequestType}, Status: ${request.Status}`);

    res.status(200).json({
      success: true,
      message: "Backdated request details retrieved successfully",
      data: formattedResponse
    });

  } catch (error) {
    errorLog(endpoint, `Get backdated request details failed for request ${req.params.requestId}: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching request details",
      error: error.message
    });
  }
};
// to view complete details of Backdated request
const getAllBackdatedRequests = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const userId = req.user.emp_id;
    const role = req.user.role;

    let query = `
  SELECT 
    br.RequestID,
    br.RequestType,
    br.CaseID,
    br.Status,
    br.RequestRemark,
    br.RejectRemark,
    br.RequestDate,
    br.ResolvedDate,
    DATE_FORMAT(br.created_at, '%Y-%m-%d %H:%i:%s') as created_at,
    DATE_FORMAT(br.updated_at, '%Y-%m-%d %H:%i:%s') as updated_at,
    a.emp_id as admin_emp_id,
    a.emp_name as admin_name,
    a.emp_email as admin_email,
    r.emp_id as resolver_emp_id,
    r.emp_name as resolver_name,
    r.emp_email as resolver_email,
    br.RequestData
  FROM backdatedrequests br
  LEFT JOIN master.emp a ON br.AdminUserID = a.emp_id
  LEFT JOIN master.emp r ON br.ResolvedBy = r.emp_id
`;

    let params = [];

    // ✅ KEY CHANGE
    if (role === "ADMIN") {
      query += ` WHERE br.AdminUserID = ?`;
      params.push(userId);
    }

    query += ` ORDER BY br.created_at DESC`;

    const [rows] = await pool.query(query, params);

    // Process each row to parse JSON and add formatted details
    const requests = rows.map(row => {
      // Parse RequestData JSON with better error handling
      let requestData = {};
      let parseError = null;

      if (row.RequestData) {
        try {
          if (typeof row.RequestData === "string") {
            requestData = JSON.parse(row.RequestData);
          } else {
            requestData = row.RequestData; // ✅ already object
          }
        } catch (e) {
          parseError = e.message;
          requestData = {
            raw: row.RequestData,
            note: "Could not parse as JSON"
          };
        }
      }

      // Extract key information from RequestData based on request type
      let caseDetails = {};
      let intendedUser = null;
      let selectedDate = null;

      if (row.RequestType === 'Backdated_Create') {
        caseDetails = requestData.caseData || {};
        intendedUser = requestData.intendedUser || null;
        selectedDate = requestData.selectedDate || null;
      } else if (row.RequestType === 'Backdated_Modify') {
        caseDetails = {
          original: requestData.originalData || {},
          modifications: requestData.modifications || {}
        };
        intendedUser = requestData.intendedUser || null;
        selectedDate = requestData.selectedDate || null;
      } else if (row.RequestType === 'Backdated_Archive') {
        caseDetails = {
          currentStatus: requestData.currentStatus || null
        };
        selectedDate = requestData.selectedDate || null;
      }

      return {
        requestId: row.RequestID,
        requestType: row.RequestType,
        caseId: row.CaseID,
        status: row.Status,
        requestRemark: row.RequestRemark,
        rejectRemark: row.RejectRemark,
        requestDate: row.RequestDate,
        resolvedDate: row.ResolvedDate,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        admin: {
          emp_id: row.admin_emp_id,
          name: row.admin_name,
          email: row.admin_email
        },
        resolver: row.resolver_emp_id ? {
          emp_id: row.resolver_emp_id,
          name: row.resolver_name,
          email: row.resolver_email
        } : null,
        requestDetails: {
          type: row.RequestType,
          selectedDate: selectedDate,
          intendedUser: intendedUser,
          caseDetails: caseDetails,
          rawData: requestData,
          parseError: parseError
        }
      };
    });

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${requests.length} backdated requests`);

    res.status(200).json({
      success: true,
      count: requests.length,
      data: requests
    });

  } catch (error) {
    errorLog(endpoint, `Get all backdated requests failed: ${error.message}`);

    res.status(500).json({
      success: false,
      message: "Server error while fetching backdated requests",
      error: error.message
    });
  }
};











module.exports = {
  superAdminCreateBackdated,
  superAdminModifyDirect,
  superAdminArchiveDirect,
  adminRaiseBackdatedRequest,
  adminRaiseModifyRequest,
  adminRaiseArchiveRequest,
  getAllRequests,
  processAdminRequest,
  getAllLatestCases,
  getArchivedCases,
  getArchivedcasehistory,
  getBackdatedRequestDetails,
  getAllBackdatedRequests
};