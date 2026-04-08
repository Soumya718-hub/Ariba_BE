const { pool } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

// ==================== USER DASHBOARD APIS ====================

// 1. Get dashboard card counts for logged-in user
// Helper function to build date condition for getUserDashboardCounts 
const buildDateCondition = (startDate, endDate) => {
  if (startDate && endDate) {
    return {
      condition: ` AND DATE(cl.created_at) BETWEEN ? AND ?`,
      params: [startDate, endDate]
    };
  }
  return { condition: "", params: [] };
};

// Helper function to build main dashboard query for getUserDashboardCounts 
const buildDashboardQuery = (dateCondition) => {
  return `
    WITH UserCases AS (
      SELECT DISTINCT cl.CaseID
      FROM calllogs cl
      WHERE (cl.ModifiedBy = ? OR cl.ForwardedToUserID = ?)
        AND cl.IsArchived = 0
        ${dateCondition}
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
    ),
    EligibleCases AS (
      SELECT 
        cl.CaseID,
        cl.Status,
        cl.ForwardedToUserID,
        cl.ForwardedSeen,
        ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
      FROM calllogs cl
      WHERE cl.CaseID IN (SELECT CaseID FROM UserCases)
        AND cl.CaseID NOT IN (SELECT CaseID FROM CasesToExclude)
        AND cl.IsArchived = 0
        ${dateCondition}
    )
    SELECT 
      COUNT(*) as total_calls,
      SUM(CASE WHEN Status = 'Open' THEN 1 ELSE 0 END) as open_calls,
      SUM(CASE WHEN Status = 'Resolved' THEN 1 ELSE 0 END) as resolved_calls,
      SUM(CASE WHEN Status = 'Pending_Updates' THEN 1 ELSE 0 END) as pending_updates_calls,
      SUM(CASE WHEN Status = 'Follow_up' THEN 1 ELSE 0 END) as follow_up_calls,
      SUM(CASE WHEN Status = 'Closed' THEN 1 ELSE 0 END) as closed_calls,
      SUM(CASE WHEN ForwardedToUserID = ? THEN 1 ELSE 0 END) as forwarded_to_me,
      SUM(CASE WHEN ForwardedToUserID = ? AND ForwardedSeen = FALSE THEN 1 ELSE 0 END) as unseen_forwarded
    FROM EligibleCases
    WHERE rn = 1
  `;
};

// Helper function to build unseen forwarded cases query for getUserDashboardCounts 
const buildUnseenQuery = (dateCondition) => {
  return `
    WITH UserCases AS (
      SELECT DISTINCT cl.CaseID
      FROM calllogs cl
      WHERE (cl.ModifiedBy = ? OR cl.ForwardedToUserID = ?)
        AND cl.IsArchived = 0
        ${dateCondition}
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
    ),
    EligibleCases AS (
      SELECT 
        cl.CaseID,
        cl.ForwardedToUserID,
        cl.ForwardedSeen,
        cl.ModifiedBy,
        cl.BuyerSupplierName as name,
        cl.CallType,
        cl.Priority,
        cl.Status,
        cl.created_at,
        f.emp_name as forwarded_emp_name,
        m.emp_name as modified_emp_name,
        ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
      FROM calllogs cl
      LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
      LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
      WHERE cl.CaseID IN (SELECT CaseID FROM UserCases)
        AND cl.CaseID NOT IN (SELECT CaseID FROM CasesToExclude)
        AND cl.IsArchived = 0
        AND cl.ForwardedToUserID = ?
        AND cl.ForwardedSeen = FALSE
        ${dateCondition}
    )
    SELECT 
      CaseID,
      ForwardedToUserID,
      CONCAT(forwarded_emp_name, ' (', ForwardedToUserID, ')') as forwarded_to_name,
      ModifiedBy,
      CONCAT(modified_emp_name, ' (', ModifiedBy, ')') as forwarded_by_name,
      name,
      CallType,
      Priority,
      Status,
      DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as forwarded_date,
      TIMESTAMPDIFF(MINUTE, created_at, NOW()) as minutes_ago
    FROM EligibleCases
    WHERE rn = 1
    ORDER BY forwarded_date DESC
    LIMIT 5
  `;
};

// Helper function to build query parameters for getUserDashboardCounts 
const buildQueryParams = (userId, dateConditionParams, hasDateFilter) => {
  const params = [];
  params.push(userId, userId); // UserCases
  if (hasDateFilter) params.push(...dateConditionParams);
  params.push(userId); // CasesToExclude
  if (hasDateFilter) params.push(...dateConditionParams);
  params.push(userId, userId); // Forwarded counts
  return params;
};

// Helper function to build unseen query parameters for getUserDashboardCounts 
const buildUnseenParams = (userId, dateConditionParams, hasDateFilter) => {
  const unseenParams = [];
  
  // Combine first two pushes
  if (hasDateFilter) {
    unseenParams.push(userId, userId, ...dateConditionParams, userId, userId, ...dateConditionParams);
  } else {
    unseenParams.push(userId, userId, userId, userId);
  }
  
  return unseenParams;
};

// Helper function to format dashboard response for getUserDashboardCounts 
const formatDashboardResponse = (counts, unseenForwarded, startDate, endDate) => {
  const unseenCount = Number.parseInt(counts.unseen_forwarded) || 0;
  let notificationMessage;
  if (unseenCount === 0) {
    notificationMessage = "No new forwarded cases";
  } else {
    const pluralSuffix = unseenCount === 1 ? '' : 's';
    notificationMessage = `You have ${unseenCount} unread forwarded case${pluralSuffix}`;
  }

  return {
    success: true,
    message: "Dashboard counts retrieved successfully",
    data: {
      counts: {
        total_calls: Number.parseInt(counts.total_calls) || 0,
        open_calls: Number.parseInt(counts.open_calls) || 0,
        resolved_calls: Number.parseInt(counts.resolved_calls) || 0,
        pending_updates_calls: Number.parseInt(counts.pending_updates_calls) || 0,
        follow_up_calls: Number.parseInt(counts.follow_up_calls) || 0,
        closed_calls: Number.parseInt(counts.closed_calls) || 0,
        forwarded: Number.parseInt(counts.forwarded_to_me) || 0
      },

      notification: {
        has_unseen: unseenCount > 0,
        unseen_count: unseenCount,
        total_forwarded: Number.parseInt(counts.forwarded_to_me) || 0,
        recent_unseen: unseenForwarded,
        message: notificationMessage
      },
      filters: {
        startDate: startDate || null,
        endDate: endDate || null
      }
    }
  };
};

// Main  getUserDashboardCounts Function 
const getUserDashboardCounts = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const userId = req.user.emp_id;
    const { startDate, endDate } = req.query;

    // Build date condition
    const dateConditionObj = buildDateCondition(startDate, endDate);
    const hasDateFilter = startDate && endDate;

    // Execute main counts query
    const mainQuery = buildDashboardQuery(dateConditionObj.condition);
    const mainParams = buildQueryParams(userId, dateConditionObj.params, hasDateFilter);
    const [rows] = await pool.query(mainQuery, mainParams);
    const counts = rows[0];

    // Execute unseen forwarded cases query
    const unseenQuery = buildUnseenQuery(dateConditionObj.condition);
    const unseenParams = buildUnseenParams(userId, dateConditionObj.params, hasDateFilter);
    const [unseenForwarded] = await pool.query(unseenQuery, unseenParams);

    // Logging (unchanged)
    let dateRangeLog = '';
    if (startDate && endDate) dateRangeLog = ` for date range: ${startDate} to ${endDate}`;
    
    infoLog(endpoint, `Dashboard counts retrieved${dateRangeLog} - Total: ${counts.total_calls || 0}, Open: ${counts.open_calls || 0}, Follow_up: ${counts.follow_up_calls || 0}, Forwarded: ${counts.forwarded_to_me || 0}, Unseen: ${counts.unseen_forwarded || 0}`);

    // Send response (FORMAT UNCHANGED)
    res.status(200).json(formatDashboardResponse(counts, unseenForwarded, startDate, endDate));

  } catch (error) {
    errorLog(endpoint, `Get user dashboard counts failed: ${error.message}`);
    res.status(500).json({
      success: false,
      message: "Server error while fetching dashboard counts",
      error: error.message
    });
  }
};
const markForwardedAsSeen = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const userId = req.user.emp_id;
    const { caseId } = req.body;

    if (caseId) {
      // Mark specific case as seen
      await pool.query(
        `UPDATE calllogs 
         SET ForwardedSeen = TRUE 
         WHERE CaseID = ? AND ForwardedToUserID = ?`,
        [caseId, userId]
      );
      
      infoLog(endpoint, `Marked case ${caseId} as seen`);
    } else {
      // Mark all as seen
      const [result] = await pool.query(
        `UPDATE calllogs 
         SET ForwardedSeen = TRUE 
         WHERE ForwardedToUserID = ? AND ForwardedSeen = FALSE`,
        [userId]
      );
      
      infoLog(endpoint, `Marked all forwarded cases as seen (affected rows: ${result.affectedRows})`);
    }

    res.status(200).json({
      success: true,
      message: "Forwarded cases marked as seen"
    });

  } catch (error) {
    errorLog(endpoint, `Mark forwarded as seen failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 2. Get filtered cases based on card click with date range
const getUserFilteredCases = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const userId = req.user.emp_id;
    const { cardType, startDate, endDate } = req.body;
 
    if (!cardType) {
      errorLog(endpoint, "Card type missing for filtered cases");
      return res.status(400).json({ success: false, message: "Card type is required" });
    }
 
    let dateCondition = "";

if (startDate && endDate) {
  dateCondition = ` AND DATE(cl.created_at) BETWEEN ? AND ?`;
}

    let finalWhereCondition = "";
    let hasForwardedParam = false;
 
    switch (cardType) {
      case "total":
        finalWhereCondition = "1=1";
        break;
      case "open":
        finalWhereCondition = "Status = 'Open'";
        break;
      case "resolved":
        finalWhereCondition = "Status = 'Resolved'";
        break;
      case "pending_updates":
        finalWhereCondition = "Status = 'Pending_Updates'";
        break;
      case "follow_up":
        finalWhereCondition = "Status = 'Follow_up'";
        break;
      case "closed":
        finalWhereCondition = "Status = 'Closed'";
        break;
      case "forwarded":
      case "forwarded_to_me":
        finalWhereCondition = "ForwardedToUserID = ?";
        hasForwardedParam = true;
        break;
      default:
        errorLog(endpoint, `Invalid card type: ${cardType}`);
        return res.status(400).json({ success: false, message: "Invalid card type" });
    }
 
    let query = `
      WITH UserCases AS (
        SELECT DISTINCT cl.CaseID
        FROM calllogs cl
        WHERE (cl.ModifiedBy = ? OR cl.ForwardedToUserID = ?)
          AND cl.IsArchived = 0
          ${dateCondition}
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
      ),
      EligibleCases AS (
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
          cl.RemarksBuyerSupplier,
          cl.RemarksInternal,
          DATE_FORMAT(cl.FollowUpDate, '%Y-%m-%d') as FollowUpDate,
          DATE_FORMAT(cl.ExpiryDate, '%Y-%m-%d') as ExpiryDate,
          DATE_FORMAT(cl.created_at, '%Y-%m-%d') as LogDate,
          cl.created_at as activity_timestamp,
          c.ClientID,
          cli.ClientName,
          c.CreatedBy,
          CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
          ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
        FROM calllogs cl
        JOIN cases c ON cl.CaseID = c.CaseID
        JOIN clients cli ON c.ClientID = cli.ClientID
        LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
        LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
        LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
        WHERE cl.CaseID IN (SELECT CaseID FROM UserCases)
          AND cl.CaseID NOT IN (SELECT CaseID FROM CasesToExclude)
          AND cl.IsArchived = 0
          ${dateCondition}
      )
      SELECT * FROM EligibleCases WHERE rn = 1 AND ${finalWhereCondition}
    `;

    // Build params in correct order
    const params = [];
    params.push(userId, userId); // UserCases
    if (startDate && endDate) params.push(startDate, endDate);
    params.push(userId); // CasesToExclude
    if (startDate && endDate) params.push(startDate, endDate);
    
    // For forwarded card, add userId for ForwardedToUserID condition
    if (hasForwardedParam) {
      params.push(userId);
    }
    
    query += ` ORDER BY activity_timestamp DESC`;
 
    console.log("Filtered query params:", params);
    const [rows] = await pool.query(query, params);
    
    infoLog(endpoint, `Successfully retrieved ${rows.length} ${cardType} cases`);
    
    res.status(200).json({
      success: true,
      message: `${cardType} cases retrieved successfully`,
      data: {
        card_type: cardType,
        filters: {
          startDate: startDate || null,
          endDate: endDate || null,
        },
        summary: {
          total_records: rows.length,
          unique_cases: rows.length,
        },
        cases: rows,
      },
    });
  } catch (error) {
    errorLog(endpoint, `Get user filtered cases failed: ${error.message}`);
    console.error("Full error:", error);
    res.status(500).json({
      success: false,
      message: "Server error while fetching filtered cases",
      error: error.message,
    });
  }
};
// ==================== ADMIN DASHBOARD APIS ====================

// 1. Get weekly summary report for graph (current week)
const getWeeklySummary = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    // Get data for current week
    const [rows] = await pool.query(`
      SELECT 
        ANY_VALUE(DATE_FORMAT(created_at, '%Y-%m-%d')) as date,
        ANY_VALUE(DAYNAME(created_at)) as day_name,
        COUNT(DISTINCT CaseID) as total_calls,
        SUM(CASE WHEN Status = 'Open' THEN 1 ELSE 0 END) as open_calls,
        SUM(CASE WHEN Status = 'Pending_Updates' THEN 1 ELSE 0 END) as pending_updates_calls,
        SUM(CASE WHEN Status = 'Follow_up' THEN 1 ELSE 0 END) as follow_up_calls,
        SUM(CASE WHEN Status = 'Resolved' THEN 1 ELSE 0 END) as resolved_calls,
        SUM(CASE WHEN Status = 'Closed' THEN 1 ELSE 0 END) as closed_calls,
        SUM(CASE WHEN Status = 'Forwarded' THEN 1 ELSE 0 END) as forwarded_calls,
        SUM(CASE WHEN Status = 'Archived' THEN 1 ELSE 0 END) as archived_calls
      FROM calllogs
      WHERE YEARWEEK(created_at, 1) = YEARWEEK(CURDATE(), 1)
        AND IsArchived = 0
      GROUP BY DATE(created_at)
      ORDER BY DATE(created_at)
    `);

    // Create a map of dates to data
    const dataMap = {};
    rows.forEach(row => {
      dataMap[row.date] = {
        total: Number.parseInt(row.total_calls),
        open: Number.parseInt(row.open_calls),
        pending_updates: Number.parseInt(row.pending_updates_calls),
        followup: Number.parseInt(row.follow_up_calls),
        resolved: Number.parseInt(row.resolved_calls),
        closed: Number.parseInt(row.closed_calls),
        forwarded: Number.parseInt(row.forwarded_calls),
        archived: Number.parseInt(row.archived_calls),
        day_name: row.day_name
      };
    });

    // Get the start of current week (Monday)
    const [mondayResult] = await pool.query(`
      SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), '%Y-%m-%d') as monday
    `);
    const monday = mondayResult[0].monday;

    // Generate all 7 days of the week
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const daysMap = {
      'Monday': 'Mon',
      'Tuesday': 'Tue', 
      'Wednesday': 'Wed',
      'Thursday': 'Thu',
      'Friday': 'Fri',
      'Saturday': 'Sat',
      'Sunday': 'Sun'
    };

    const graphData = [];
    
    // Parse monday date
    const [year, month, day] = monday.split('-').map(Number);
    
    for (let i = 0; i < 7; i++) {
      // Calculate date for each day
      const currentDate = new Date(year, month - 1, day + i);
      const y = currentDate.getFullYear();
      const m = String(currentDate.getMonth() + 1).padStart(2, '0');
      const d = String(currentDate.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;
      
      const dayName = days[i];
      const data = dataMap[dateStr] || { 
        total: 0, 
        open: 0, 
        pending_updates: 0,
        followup: 0, 
        resolved: 0,
        closed: 0,
        forwarded: 0,
        archived: 0,
        day_name: dayName 
      };
      
      graphData.push({
        day: daysMap[dayName],
        total: data.total,
        open: data.open,
        pending_updates: data.pending_updates,
        followup: data.followup,
        resolved: data.resolved,
        closed: data.closed,
        forwarded: data.forwarded,
        archived: data.archived,
        date: dateStr
      });
    }

    // Calculate weekly totals for logging
    const weeklyTotals = graphData.reduce((acc, day) => {
      acc.total += day.total;
      acc.open += day.open;
      acc.resolved += day.resolved;
      return acc;
    }, { total: 0, open: 0, resolved: 0 });

    infoLog(endpoint, `Weekly summary retrieved - Total calls: ${weeklyTotals.total}, Open: ${weeklyTotals.open}, Resolved: ${weeklyTotals.resolved}`);

    res.status(200).json({
      success: true,
      message: "Weekly summary retrieved successfully",
      data: graphData
    });

  } catch (error) {
    errorLog(endpoint, `Get weekly summary failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 1. Get admin dashboard counts with date filter
const getAdminDashboardCounts = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { startDate, endDate } = req.query;

    // Build date condition
    let dateCondition = "";
    let dateParams = [];

    if (startDate && endDate) {
      dateCondition = ` AND DATE(c.created_at) BETWEEN ? AND ?`;
      dateParams = [startDate, endDate];
    }

    const [rows] = await pool.query(`
      SELECT 
        COUNT(*) as total_calls,
        SUM(CASE WHEN CurrentStatus = 'Open' THEN 1 ELSE 0 END) as open_calls,
        SUM(CASE WHEN CurrentStatus = 'Resolved' THEN 1 ELSE 0 END) as resolved_calls,
        SUM(CASE WHEN CurrentStatus = 'Follow_up' THEN 1 ELSE 0 END) as follow_up_calls,
        SUM(CASE WHEN CurrentStatus = 'Pending_Updates' THEN 1 ELSE 0 END) as pending_updates,
        SUM(CASE WHEN CurrentStatus = 'Closed' THEN 1 ELSE 0 END) as closed_calls
      FROM cases c
      WHERE CurrentStatus != 'Archived'
        ${dateCondition}
    `, dateParams);

    const counts = rows[0];

    // Log with date range info
    let dateRangeLog = '';
    if (startDate && endDate) {
      dateRangeLog = ` for date range: ${startDate} to ${endDate}`;
    }
    
    infoLog(endpoint, `Admin dashboard counts retrieved${dateRangeLog} - Total: ${counts.total_calls || 0}, Open: ${counts.open_calls || 0}, Resolved: ${counts.resolved_calls || 0}, Follow-up: ${counts.follow_up_calls || 0}, Pending Updates: ${counts.pending_updates || 0}, Closed: ${counts.closed_calls || 0}`);

    res.status(200).json({
      success: true,
      message: "Admin dashboard counts retrieved successfully",
      data: {
        cards: {
          total_calls: counts.total_calls || 0,
          open_calls: counts.open_calls || 0,
          resolved_calls: counts.resolved_calls || 0,
          follow_up_calls: counts.follow_up_calls || 0,
          pending_updates: counts.pending_updates || 0,
          closed_calls: counts.closed_calls || 0
        },
        filters: {
          startDate: startDate || null,
          endDate: endDate || null
        }
      }
    });

  } catch (error) {
    errorLog(endpoint, `Get admin dashboard counts failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 2. Get filtered cases for admin (matching counts logic)
const getAdminFilteredCases = async (req, res) => {
  const endpoint = req.originalUrl;
 
  try {
    const { cardType, startDate, endDate } = req.body;
 
    if (!cardType) {
      errorLog(endpoint, "Card type missing for admin filtered cases");
     
      return res.status(400).json({
        success: false,
        message: "Card type is required"
      });
    }
 
    // Build date condition
    let dateCondition = "";
    let dateParams = [];

    if (startDate && endDate) {
      dateCondition = ` AND DATE(c.created_at) BETWEEN ? AND ?`;
      dateParams = [startDate, endDate];
    }
 
    let statusCondition = "";
 
    // Map card type to status (using cases.CurrentStatus)
    switch(cardType) {
      case 'total':
        // No filter - show all non-archived cases
        break;
      case 'open':
        statusCondition = "AND c.CurrentStatus = 'Open'";
        break;
      case 'resolved':
        statusCondition = "AND c.CurrentStatus = 'Resolved'";
        break;
      case 'follow_up':
        statusCondition = "AND c.CurrentStatus = 'Follow_up'";
        break;
      case 'pending_updates':
        statusCondition = "AND c.CurrentStatus = 'Pending_Updates'";
        break;
      case 'closed':
        statusCondition = "AND c.CurrentStatus = 'Closed'";
        break;
      default:
        errorLog(endpoint, `Invalid card type for admin filtered cases: ${cardType}`);
       
        return res.status(400).json({
          success: false,
          message: "Invalid card type"
        });
    }
 
    // Get latest cases with filters - using the same date logic as counts
    let query = `
      WITH LatestCases AS (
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
          c.CurrentStatus as Status,
          DATE_FORMAT(cl.FollowUpDate, '%Y-%m-%d') as FollowUpDate,
          DATE_FORMAT(cl.ExpiryDate, '%Y-%m-%d') as ExpiryDate,
          cl.RemarksBuyerSupplier,
          cl.RemarksInternal,
          c.created_at as created_date,
          c.ClientID,
          cli.ClientName,
          c.CreatedBy,
          c.CurrentStatus,
          CONCAT(cr.emp_name, ' (', cr.emp_id, ')') as created_by_name,
          ROW_NUMBER() OVER (PARTITION BY cl.CaseID ORDER BY cl.created_at DESC) as rn
        FROM calllogs cl
        JOIN cases c ON cl.CaseID = c.CaseID
        JOIN clients cli ON c.ClientID = cli.ClientID
        LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id
        LEFT JOIN master.emp m ON cl.ModifiedBy = m.emp_id
        LEFT JOIN master.emp cr ON c.CreatedBy = cr.emp_id
        WHERE c.CurrentStatus != 'Archived'  -- Exclude archived cases
          ${dateCondition}
          ${statusCondition}
      )
      SELECT * FROM LatestCases WHERE rn = 1 ORDER BY created_date DESC
    `;
 
    const params = [...dateParams];
 
    const [rows] = await pool.query(query, params);
    
    infoLog(endpoint, `Successfully retrieved ${rows.length} admin ${cardType} cases with date filter`);
 
    res.status(200).json({
      success: true,
      message: `${cardType} cases retrieved successfully`,
      count: rows.length,
      filters: {
        cardType,
        startDate: startDate || null,
        endDate: endDate || null
      },
      data: rows
    });
 
  } catch (error) {
    errorLog(endpoint, `Get admin filtered cases failed: ${error.message}`);
   
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
// Add this temporary debug endpoint
const debugCaseCounts = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    // 1. Total cases in cases table
    const [totalCases] = await pool.query(`
      SELECT COUNT(*) as total FROM cases
    `);
    
    // 2. Cases excluding Archived
    const [nonArchived] = await pool.query(`
      SELECT COUNT(*) as total 
      FROM cases 
      WHERE CurrentStatus != 'Archived'
    `);
    
    // 3. Cases by status
    const [byStatus] = await pool.query(`
      SELECT 
        CurrentStatus,
        COUNT(*) as count
      FROM cases
      GROUP BY CurrentStatus
    `);
    
    // 4. Cases that might be missing from calllogs
    const [missingFromCalllogs] = await pool.query(`
      SELECT c.CaseID, c.CurrentStatus
      FROM cases c
      LEFT JOIN calllogs cl ON c.CaseID = cl.CaseID
      WHERE cl.CaseID IS NULL
    `);

    // Log debug information
    infoLog(endpoint, `Debug counts - Total: ${totalCases[0].total}, Non-archived: ${nonArchived[0].total}, Missing from calllogs: ${missingFromCalllogs.length}`);

    // Log status breakdown
    byStatus.forEach(status => {
      infoLog(endpoint, `Status '${status.CurrentStatus || 'NULL'}': ${status.count} cases`);
    });

    // Log missing cases if any
    if (missingFromCalllogs.length > 0) {
      infoLog(endpoint, `Found ${missingFromCalllogs.length} cases missing from calllogs: ${missingFromCalllogs.map(c => c.CaseID).join(', ')}`);
    }

    res.json({
      total_cases_table: totalCases[0].total,
      non_archived_cases: nonArchived[0].total,
      by_status: byStatus,
      missing_from_calllogs: missingFromCalllogs
    });

  } catch (error) {
    errorLog(endpoint, `Debug case counts failed: ${error.message}`);
    
    res.status(500).json({ 
      error: error.message 
    });
  }
};




module.exports = {
    getUserDashboardCounts,
    markForwardedAsSeen,
    getUserFilteredCases,
    getWeeklySummary,
    getAdminDashboardCounts,
    getAdminFilteredCases,
    debugCaseCounts
};