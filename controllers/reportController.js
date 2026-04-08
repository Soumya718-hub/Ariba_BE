const { pool } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

const getReportsData = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const {
      caseId,
      startDate,
      endDate,
      username,
      clientName, 
      clientId,
      status,  // Add this line
      page = 1,
      limit = 20
    } = req.body;

    // Calculate offset
    const offset = (Number.parseInt(page) - 1) * Number.parseInt(limit);

    // Arrays for query parameters
    const params = [];
    const countParams = [];
    
    // Build WHERE conditions
    let whereConditions = [];
    
    if (caseId) {
      whereConditions.push(`cl.CaseID LIKE ?`);
      params.push(`%${caseId}%`);
      countParams.push(`%${caseId}%`);
    }

    if (startDate && endDate) {
      whereConditions.push(`DATE(cl.created_at) BETWEEN ? AND ?`);
      params.push(startDate, endDate);
      countParams.push(startDate, endDate);
    }

    if (username) {
      whereConditions.push(`c.CurrentOwner = ?`);
      params.push(username);
      countParams.push(username);
    }

    if (clientId) {
      whereConditions.push(`c.ClientID = ?`);
      params.push(clientId);
      countParams.push(clientId);
    }

    if (clientName) {
      whereConditions.push(`cli.ClientName LIKE ?`);
      params.push(`%${clientName}%`);
      countParams.push(`%${clientName}%`);
    }

    // Add status filter
    if (status) {
      whereConditions.push(`cl.Status = ?`);
      params.push(status);
      countParams.push(status);
    }
    
    // Build the WHERE clause
    const whereClause = whereConditions.length > 0 
      ? ` AND ${whereConditions.join(' AND ')}` 
      : '';

    // Main query with LatestCallLogs CTE
    let query = `
      WITH LatestCallLogs AS (
        SELECT 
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
          DATE_FORMAT(cl.created_at, '%Y-%m-%d %H:%i:%s') as created_date,
          c.ClientID,
          cli.ClientName,
          c.CreatedBy,
          CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
          c.CurrentOwner,
          CONCAT(co.emp_name, ' (', co.emp_id, ')') as current_owner_name,
          c.CurrentStatus,
          CASE 
            WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) <= 2 
                 AND DATEDIFF(cl.ExpiryDate, CURDATE()) >= 0 THEN 'warning'
            WHEN cl.ExpiryDate IS NOT NULL AND DATEDIFF(cl.ExpiryDate, CURDATE()) < 0 THEN 'overdue'
            ELSE 'normal'
          END as highlight_status,
          ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
        FROM calllogs cl
        JOIN cases c ON cl.CaseID = c.CaseID
        JOIN clients cli ON c.ClientID = cli.ClientID
        LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
        LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
        LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
        LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
        WHERE cl.IsArchived = 0
        ${whereClause}
      )
      SELECT * FROM LatestCallLogs WHERE rn = 1
    `;

    // Get total count before pagination
    const countQuery = `
      SELECT COUNT(*) as total 
      FROM (${query}) as count_table
    `;
    
    const [countResult] = await pool.query(countQuery, countParams);
    const totalRecords = countResult[0].total;

    // Add pagination to main query
    query += ` ORDER BY created_date DESC LIMIT ? OFFSET ?`;
    params.push(Number.parseInt(limit), offset);

    const [rows] = await pool.query(query, params);

    // Build filter info for logging
    const filterInfo = {
      caseId: caseId || 'any',
      dateRange: (startDate && endDate) ? `${startDate} to ${endDate}` : 'any',
      username: username || 'any',
      clientId: clientId || 'any',
      status: status || 'any',  // Add this line
      page,
      limit
    };
    const filterSummary = `CaseID: ${filterInfo.caseId}, Date: ${filterInfo.dateRange}, User: ${filterInfo.username}, Client: ${filterInfo.clientId}, Status: ${filterInfo.status}, Page: ${page}`;

    // If no data found
    if (rows.length === 0) {
      infoLog(endpoint, `No reports data found for filters - ${filterSummary}`);
      
      return res.status(200).json({
        success: true,
        message: "No reports data found for the selected filters",
        total: 0,
        pagination: {
          currentPage: Number.parseInt(page),
          totalPages: 0,
          totalRecords: 0,
          recordsPerPage: Number.parseInt(limit),
          hasNextPage: false,
          hasPreviousPage: false
        },
        data: []
      });
    }

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalRecords / Number.parseInt(limit));
    const hasNextPage = offset + Number.parseInt(limit) < totalRecords;
    const hasPreviousPage = Number.parseInt(page) > 1;

    // Success Log
    infoLog(endpoint, `Reports data retrieved - Records: ${rows.length}, Total: ${totalRecords}, Page: ${page}/${totalPages} - ${filterSummary}`);

    res.status(200).json({
      success: true,
      message: "Reports data retrieved successfully",
      total: totalRecords,
      count: rows.length,
      pagination: {
        currentPage: Number.parseInt(page),
        totalPages: totalPages,
        totalRecords: totalRecords,
        recordsPerPage: Number.parseInt(limit),
        hasNextPage: hasNextPage,
        hasPreviousPage: hasPreviousPage
      },
      filters: {
        caseId: caseId || null,
        startDate: startDate || null,
        endDate: endDate || null,
        username: username || null,
        clientId: clientId || null,
        status: status || null  // Add this line
      },
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get reports data failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error while fetching reports data",
      error: error.message
    });
  }
};

const getCaseHistoryForReport = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { caseId } = req.params;

    if (!caseId) {
      errorLog(endpoint, "Case ID missing for case history report");
      
      return res.status(400).json({
        success: false,
        message: "Case ID is required"
      });
    }

    // Get all call logs for this case with all details
    const [callLogs] = await pool.query(
      `SELECT 
        cl.LogID,
        cl.CaseID,
        cl.ForwardedToUserID,
        f.emp_name as forwarded_to_name,
        cl.ModifiedBy,
        m.emp_name as modified_by_name,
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
      errorLog(endpoint, `No history found for case ID: ${caseId}`);
      
      return res.status(404).json({
        success: false,
        message: "No history found for this case"
      });
    }

    // Calculate archived status for logging
    const isArchived = callLogs.some(log => log.IsArchived === 1);
    
    // Success Log
    infoLog(endpoint, `Case history retrieved for CaseID: ${caseId} - Total activities: ${callLogs.length}, Archived: ${isArchived ? 'Yes' : 'No'}, First activity: ${callLogs[callLogs.length - 1]?.activity_date}, Last activity: ${callLogs[0]?.activity_date}`);

    // Simple response with all data
    res.status(200).json({
      success: true,
      message: "Case history retrieved successfully",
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
          first_activity: callLogs[callLogs.length - 1]?.activity_date,
          last_activity: callLogs[0]?.activity_date,
          is_archived: isArchived
        },
        history: callLogs // All records with all columns
      }
    });

  } catch (error) {
    errorLog(endpoint, `Get case history for report failed for case ${req.params.caseId}: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error while fetching case history",
      error: error.message
    });
  }
};

const exportReportsToCSV = async (req, res) => {

  try {
    const {
      caseId,
      startDate,
      endDate,
      username,
      clientId
    } = req.body;

    // Arrays for query parameters
    const params = [];
    
    // Build WHERE conditions
    let whereConditions = [];
    
    if (caseId) {
      whereConditions.push(`cl.CaseID LIKE ?`);
      params.push(`%${caseId}%`);
    }

    if (startDate && endDate) {
      whereConditions.push(`DATE(cl.created_at) BETWEEN ? AND ?`);
      params.push(startDate, endDate);
    }

    if (username) {
      whereConditions.push(`(cl.ModifiedBy = ? OR cl.ForwardedToUserID = ? OR c.CreatedBy = ?)`);
      params.push(username, username, username);
    }

    if (clientId) {
      whereConditions.push(`c.ClientID = ?`);
      params.push(clientId);
    }

    // Build the WHERE clause
    const whereClause = whereConditions.length > 0 
      ? ` AND ${whereConditions.join(' AND ')}` 
      : '';

    // Main query with LatestCallLogs CTE - PAGINATION REMOVED
    let query = `
      WITH LatestCallLogs AS (
        SELECT 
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
          DATE_FORMAT(cl.created_at, '%Y-%m-%d %H:%i:%s') as created_date,
          c.ClientID,
          cli.ClientName,
          c.CreatedBy,
          CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
          c.CurrentOwner,
          CONCAT(co.emp_name, ' (', co.emp_id, ')') as current_owner_name,
          c.CurrentStatus,
          ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
        FROM calllogs cl
        JOIN cases c ON cl.CaseID = c.CaseID
        JOIN clients cli ON c.ClientID = cli.ClientID
        LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
        LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
        LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
        LEFT JOIN master.emp co ON c.CurrentOwner = co.emp_id
        WHERE cl.IsArchived = 0
        ${whereClause}
      )
      SELECT * FROM LatestCallLogs WHERE rn = 1 ORDER BY created_date DESC
    `;

    const [rows] = await pool.query(query, params);

    // If no data found
    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No data to export"
      });
    }

    // Set headers for file download
    const filename = `reports_export_${new Date().toISOString().split('T')[0]}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    // Send the raw data as CSV
    res.status(200).json({
      success: true,
      data: rows
    });

  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({
      success: false,
      message: "Server error while exporting data",
      error: error.message
    });
  }
};
module.exports = {
  getReportsData,
  getCaseHistoryForReport,
  exportReportsToCSV 
}