const request = require('supertest');
const express = require('express');
const caseRoutes = require('../routes/caseRoutes');

// Mock dependencies
jest.mock('../config/dbConfig/db', () => ({
  pool: { 
    query: jest.fn(),
    getConnection: jest.fn() 
  },
  pool1: { query: jest.fn() }
}));

jest.mock('../config/loggerConfig/logger', () => ({
  infoLog: jest.fn(),
  errorLog: jest.fn()
}));

jest.mock('../helpers/helper', () => ({
  generateCaseId: jest.fn(),
  calculateExpiryDate: jest.fn(),
  checkCasePermission: jest.fn()
}));

// Mock JWT
jest.mock('jsonwebtoken');

// Mock auth middleware directly
jest.mock('../middleware/authMiddleware', () => ({
  verifyToken: (req, res, next) => {
    req.user = { emp_id: 123, role: ['USER'] };
    next();
  },
  authorizeRoles: () => (req, res, next) => next()
}));

const { pool } = require('../config/dbConfig/db');
const { generateCaseId, calculateExpiryDate,checkCasePermission  } = require('../helpers/helper');

// Mock connection
const mockConnection = {
  beginTransaction: jest.fn(),
  query: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  release: jest.fn()
};

// Create test app
const app = express();
app.use(express.json());
app.use('/cases', caseRoutes);

//create Case api

describe('Create Case API Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  const validCase = {
    clientId: 1,
    name: 'Test Client',
    callType: 'PO',
    poSubtype: 'SR Raised', // Changed from 'Import' to valid enum value
    callMode: 'Phone',
    priority: 'high', // Changed from 'High' to match enum ('high', 'low', 'normal')
    status: 'Open', // Valid enum value
    followUpDate: '2024-12-31',
    remarksBuyer: 'Buyer remarks',
    remarksInternal: 'Internal remarks'
  };

  test('Should return 400 if required fields missing', async () => {
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send({ clientId: 1, name: 'Test' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Required fields are missing');
    expect(res.body.required).toEqual(['clientId', 'name', 'callType', 'callMode', 'priority', 'status']);
  });

  test('Should return 400 if PO subtype missing when callType is PO', async () => {
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send({ ...validCase, poSubtype: null });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('PO subtype is required when CallType is PO');
  });

  test('Should return 400 if invalid client ID', async () => {
    pool.query.mockResolvedValueOnce([[]]); // No client found
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validCase);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid client ID');
  });

  test('Should create case successfully without forwarding', async () => {
    // Mock client found
    pool.query.mockResolvedValueOnce([[{ Client_shortForm: 'TEST' }]]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-001');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-15');
    
    // Mock insert into cases
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    
    // Mock insert into calllogs
    mockConnection.query.mockResolvedValueOnce([{ insertId: 456 }]); // calllogs insert
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validCase);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Case created successfully');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      logId: 456,
      createdBy: 123,
      forwardedTo: undefined,
      currentOwner: 123,
      status: 'Open'
    });
    
    // Verify the correct PO_subtype was used
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining(['SR Raised'])
    );
    
    expect(mockConnection.beginTransaction).toHaveBeenCalled();
    expect(mockConnection.commit).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should create case with forwarding to different user', async () => {
    const caseWithForward = { ...validCase, forwardedTo: 456 };
    
    // Mock client found
    pool.query.mockResolvedValueOnce([[{ Client_shortForm: 'TEST' }]]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-002');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-15');
    
    // Mock inserts
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]); // calllogs insert
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(caseWithForward);
    
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Case created and forwarded successfully');
    expect(res.body.data.forwardedTo).toBe(456);
    expect(res.body.data.currentOwner).toBe(456);
  });

  test('Should create case with self assignment', async () => {
    const caseWithSelfAssign = { ...validCase, forwardedTo: 123 };
    
    // Mock client found
    pool.query.mockResolvedValueOnce([[{ Client_shortForm: 'TEST' }]]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-003');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-15');
    
    // Mock inserts
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    mockConnection.query.mockResolvedValueOnce([{ insertId: 101 }]); // calllogs insert
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(caseWithSelfAssign);
    
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Case created and assigned successfully');
    expect(res.body.data.forwardedTo).toBe(123);
    expect(res.body.data.currentOwner).toBe(123);
  });

  test('Should create case with different PO subtypes', async () => {
    const poSubtypes = ['SR Raised', 'Helpdesk Raised', 'Resolved'];
    
    for (const subtype of poSubtypes) {
      // Reset mocks for each test
      jest.clearAllMocks();
      pool.getConnection.mockResolvedValue(mockConnection);
      
      const caseWithSubtype = { ...validCase, poSubtype: subtype };
      
      // Mock client found
      pool.query.mockResolvedValueOnce([[{ Client_shortForm: 'TEST' }]]);
      
      // Mock generateCaseId
      generateCaseId.mockResolvedValue(`TEST-2024-00${poSubtypes.indexOf(subtype) + 1}`);
      
      // Mock calculateExpiryDate
      calculateExpiryDate.mockReturnValue('2025-01-15');
      
      // Mock inserts
      mockConnection.query.mockResolvedValueOnce({}); // cases insert
      mockConnection.query.mockResolvedValueOnce([{ insertId: 500 + poSubtypes.indexOf(subtype) }]); // calllogs insert
      
      const res = await request(app)
        .post('/cases/create')
        .set('Authorization', 'Bearer fake-token')
        .send(caseWithSubtype);
      
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      
      // Verify the correct PO_subtype was used
      expect(mockConnection.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO calllogs'),
        expect.arrayContaining([subtype])
      );
    }
  });

  test('Should handle transaction rollback on error', async () => {
    // Mock client found
    pool.query.mockResolvedValueOnce([[{ Client_shortForm: 'TEST' }]]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-004');
    
    // Mock insert failure
    mockConnection.query.mockRejectedValueOnce(new Error('Insert failed'));
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validCase);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .post('/cases/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validCase);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

// Update Case api

describe('Update Case API Tests', () => {
  const updateData = {
    caseId: 'TEST-2024-001',
    name: 'Updated Client',
    callType: 'PO',
    poSubtype: 'SR Raised',
    callMode: 'Email',
    priority: 'high',
    status: 'Pending_Updates',
    followUpDate: '2025-01-15',
    remarksBuyer: 'Updated buyer remarks',
    remarksInternal: 'Updated internal remarks'
  };

  const mockCurrentCase = {
    CaseID: 'TEST-2024-001',
    BuyerSupplierName: 'Old Client',
    CallType: 'PO',
    PO_subtype: 'SR Raised',
    CallMode: 'Phone',
    Priority: 'high',
    Status: 'Open',
    FollowUpDate: '2024-12-31',
    RemarksBuyerSupplier: 'Old buyer remarks',
    RemarksInternal: 'Old internal remarks',
    ForwardedToUserID: 123,
    ModifiedBy: 123
  };

  test('Should return 400 if caseId missing', async () => {
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send({ status: 'Pending_Updates' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case ID is required for update');
  });

  test('Should return 403 if user has no permission', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: false,
      message: 'You do not have permission to edit this case'
    });
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('You do not have permission to edit this case');
  });

  test('Should return 404 if case not found', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[]]); // No case found
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case not found');
  });

  test('Should return 400 if case is already Resolved', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[{ ...mockCurrentCase, Status: 'Resolved' }]]);
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Cannot update case because it is already Resolved');
  });

  test('Should return 400 if case is already Closed', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[{ ...mockCurrentCase, Status: 'Closed' }]]);
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Cannot update case because it is already Closed');
  });

  test('Should return 400 if PO subtype missing when callType is PO', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    // Mock the current case query with existing data
    pool.query.mockResolvedValueOnce([[{
      CaseID: 'TEST-2024-001',
      CallType: 'NON-PO',
      Status: 'Open',
      BuyerSupplierName: 'Test',
      CallMode: 'Phone',
      Priority: 'high',
      FollowUpDate: '2024-12-31',
      ForwardedToUserID: 123,
      ModifiedBy: 123,
      PO_subtype: null
    }]]);
    
    calculateExpiryDate.mockReturnValue('2025-01-15');
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send({ 
        caseId: 'TEST-2024-001', 
        callType: 'PO',
      });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('PO subtype is required when CallType is PO');
  });

  test('Should update case successfully without forwarding', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    calculateExpiryDate.mockReturnValue('2025-02-01');
    mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]); // calllogs insert
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Case updated successfully');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      logId: 789,
      updatedBy: 123,
      forwardedTo: undefined,
      status: 'Pending_Updates',
      transferType: 'FORWARD',
      nextEditableBy: 123,
      permissionMessage: 'You can still edit this case until you forward it.'
    });
    
    expect(mockConnection.beginTransaction).toHaveBeenCalled();
    expect(mockConnection.commit).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
    
    // Verify the correct INSERT was called with TransferType 'FORWARD'
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-001',
        undefined, // forwardedTo
        'FORWARD', // TransferType
        123, // loggedInUser
        'Updated Client', // name
        'PO', // callType
        'SR Raised', // poSubtype
        'Email', // callMode
        'high', // priority
        'Pending_Updates', // status
        '2025-01-15', // followUpDate
        '2025-02-01', // expiryDate
        'Updated buyer remarks', // remarksBuyer
        'Updated internal remarks' // remarksInternal
      ])
    );
  });

  test('Should update case with forwarding to different user', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    calculateExpiryDate.mockReturnValue('2025-02-01');
    mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]); // calllogs insert
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    
    const updateWithForward = { ...updateData, forwardedTo: 456 };
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateWithForward);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Case forwarded to user 456. You no longer have edit access.');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      logId: 789,
      updatedBy: 123,
      forwardedTo: 456,
      status: 'Pending_Updates',
      transferType: 'FORWARD',
      nextEditableBy: 456,
      permissionMessage: 'This case is now owned by user 456. Only they can edit it further.'
    });
  });

  test('Should use existing values if new ones not provided', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    calculateExpiryDate.mockReturnValue('2025-01-15');
    mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]); // calllogs insert
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send({ caseId: 'TEST-2024-001', remarksInternal: 'Only this changed' });
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify existing values were used with TransferType 'FORWARD'
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-001',
        undefined, // forwardedTo
        'FORWARD', // TransferType
        123, // loggedInUser
        'Old Client', // existing BuyerSupplierName
        'PO', // existing CallType
        'SR Raised', // existing PO_subtype
        'Phone', // existing CallMode
        'high', // existing Priority
        'Open', // existing Status
        '2024-12-31', // existing FollowUpDate
        '2025-01-15', // expiryDate
        'Old buyer remarks', // existing RemarksBuyerSupplier
        'Only this changed' // new remarksInternal
      ])
    );
  });

  test('Should handle all valid PO subtypes', async () => {
    const poSubtypes = ['SR Raised', 'Helpdesk Raised', 'Resolved'];
    
    for (const subtype of poSubtypes) {
      jest.clearAllMocks();
      pool.getConnection.mockResolvedValue(mockConnection);
      
      checkCasePermission.mockResolvedValueOnce({
        hasPermission: true,
        message: 'Permission granted'
      });
      
      pool.query.mockResolvedValueOnce([[{ ...mockCurrentCase, PO_subtype: subtype }]]);
      calculateExpiryDate.mockReturnValue('2025-02-01');
      mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]);
      mockConnection.query.mockResolvedValueOnce({});
      
      const res = await request(app)
        .put('/cases/update')
        .set('Authorization', 'Bearer fake-token')
        .send({ ...updateData, poSubtype: subtype });
      
      expect(res.status).toBe(200);
    }
  });

  test('Should handle transaction rollback on error', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    calculateExpiryDate.mockReturnValue('2025-02-01');
    mockConnection.query.mockRejectedValueOnce(new Error('Insert failed'));
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle server error', async () => {
    checkCasePermission.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .put('/cases/update')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

//get logged call api

describe('Get Logged Calls API Tests', () => {
  const userId = 123;
  
  const mockLoggedCalls = [
    {
      LogID: 1,
      CaseID: 'TEST-2024-001',
      ClientID: 1,
      ClientName: 'Test Client',
      ForwardedToUserID: null,
      name: 'Test Supplier',
      CallType: 'PO',
      CallMode: 'Phone',
      Priority: 'high',
      Status: 'Open',
      RemarksBuyerSupplier: 'Test remarks',
      RemarksInternal: 'Internal remarks',
      forwarded_to_name: null,
      LogDate: '2024-03-15',
      FollowUpDate: '2024-03-20',
      ExpiryDate: '2024-03-25',
      highlight_status: 'normal',
      activity_timestamp: '2024-03-15 10:30:00',
      rn: 1
    },
    {
      LogID: 2,
      CaseID: 'TEST-2024-002',
      ClientID: 2,
      ClientName: 'Another Client',
      ForwardedToUserID: 456,
      name: 'Another Supplier',
      CallType: 'NON-PO',
      CallMode: 'Email',
      Priority: 'normal',
      Status: 'In Progress',
      RemarksBuyerSupplier: 'More remarks',
      RemarksInternal: 'More internal',
      forwarded_to_name: 'John (456)',
      LogDate: '2024-03-14',
      FollowUpDate: '2024-03-19',
      ExpiryDate: '2024-03-24',
      highlight_status: 'warning',
      activity_timestamp: '2024-03-14 14:20:00',
      rn: 1
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return logged calls successfully', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls]) // First query for logged calls
      .mockResolvedValueOnce([[{ count: 2 }]]); // Second query for forwarded count
    
    const res = await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(2);
    expect(res.body.data).toEqual(mockLoggedCalls);
    expect(res.body.forwarded_notification).toBe(2);
  });

  test('Should filter by status', async () => {
    pool.query
      .mockResolvedValueOnce([[mockLoggedCalls[0]]]) // Only Open cases
      .mockResolvedValueOnce([[{ count: 2 }]]);
    
    const res = await request(app)
      .get('/cases/logged-calls?status=Open')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data[0].Status).toBe('Open');
  });

  test('Should filter by date range', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls])
      .mockResolvedValueOnce([[{ count: 2 }]]);
    
    const res = await request(app)
      .get('/cases/logged-calls?dateFrom=2024-03-01&dateTo=2024-03-31')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('Should filter by both status and date range', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls])
      .mockResolvedValueOnce([[{ count: 2 }]]);
    
    const res = await request(app)
      .get('/cases/logged-calls?status=Open&dateFrom=2024-03-01&dateTo=2024-03-31')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
  });

  test('Should return empty array with message when no logged calls', async () => {
    pool.query
      .mockResolvedValueOnce([[]]) // No logged calls
      .mockResolvedValueOnce([[{ count: 0 }]]); // No forwarded
    
    const res = await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(0);
    expect(res.body.data).toEqual([]);
    expect(res.body.forwarded_notification).toBe(0);
  });

  test('Should calculate highlight_status correctly', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    const nextWeek = new Date(Date.now() + 7*86400000).toISOString().split('T')[0];
    
    const callsWithExpiry = [
      { ...mockLoggedCalls[0], ExpiryDate: tomorrow, highlight_status: 'warning' },
      { ...mockLoggedCalls[1], ExpiryDate: yesterday, highlight_status: 'overdue' },
      { ...mockLoggedCalls[0], CaseID: 'TEST-2024-003', ExpiryDate: nextWeek, highlight_status: 'normal' }
    ];
    
    pool.query
      .mockResolvedValueOnce([callsWithExpiry])
      .mockResolvedValueOnce([[{ count: 0 }]]);
    
    const res = await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].highlight_status).toBe('warning');
    expect(res.body.data[1].highlight_status).toBe('overdue');
    expect(res.body.data[2].highlight_status).toBe('normal');
  });

  test('Should return correct forwarded notification count', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls])
      .mockResolvedValueOnce([[{ count: 5 }]]);
    
    const res = await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.forwarded_notification).toBe(5);
    
    // Verify forwarded count query uses TransferType = 'FORWARD'
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('TransferType = \'FORWARD\''),
      [userId]
    );
  });

  test('Should only return unarchived calls', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls])
      .mockResolvedValueOnce([[{ count: 0 }]]);
    
    await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    // Verify IsArchived filter is applied in the query
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('AND cl.IsArchived = 0'),
      expect.any(Array)
    );
  });

  test('Should exclude cases transferred by current user', async () => {
    pool.query
      .mockResolvedValueOnce([mockLoggedCalls])
      .mockResolvedValueOnce([[{ count: 0 }]]);
    
    await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    // Verify CasesToExclude CTE filters out cases where last transfer was by current user
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('TransferType = \'TRANSFER\''),
      expect.any(Array)
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('last_transfer_by = ?'),
      expect.arrayContaining([userId, userId, userId])
    );
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .get('/cases/logged-calls')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

//get loggedcall history of a case

describe('Get Case History API Tests', () => {
  const mockHistoryRows = [
    {
      LogID: 1,
      CaseID: 'TEST-2024-001',
      ForwardedToUserID: '123',
      ForwardedSeen: 0,
      ModifiedBy: '123',
      BuyerSupplierName: 'Test Supplier',
      CallType: 'PO',
      PO_subtype: 'SR Raised',
      CallMode: 'Phone',
      Priority: 'high',
      Status: 'Open',
      FollowUpDate: '2024-03-20',
      ExpiryDate: '2024-03-25',
      RemarksBuyerSupplier: 'Initial remarks',
      RemarksInternal: 'Internal remarks',
      IsArchived: 0,
      ClientName: 'Test Client',
      formatted_date: '2024-03-15 10:30:00',
      modified_by_name: 'John Doe (123)',
      forwarded_to_name: 'John Doe (123)'
    },
    {
      LogID: 2,
      CaseID: 'TEST-2024-001',
      ForwardedToUserID: '456',
      ForwardedSeen: 0,
      ModifiedBy: '123',
      BuyerSupplierName: 'Test Supplier',
      CallType: 'PO',
      PO_subtype: 'Helpdesk Raised',
      CallMode: 'Email',
      Priority: 'normal',
      Status: 'In Progress',
      FollowUpDate: '2024-03-22',
      ExpiryDate: '2024-03-27',
      RemarksBuyerSupplier: 'Updated remarks',
      RemarksInternal: 'Updated internal',
      IsArchived: 0,
      ClientName: 'Test Client',
      formatted_date: '2024-03-16 14:20:00',
      modified_by_name: 'John Doe (123)',
      forwarded_to_name: 'Jane Smith (456)'
    }
  ];

  test('Should return case history successfully', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(2);
    expect(res.body.data).toEqual(mockHistoryRows);
    
    // Verify correct caseId was used in query
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE cl.CaseID = ?'),
      ['TEST-2024-001']
    );
  });

  test('Should return empty array with message when no history found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-999/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No history found for this case');
    expect(res.body.count).toBe(0);
    expect(res.body.data).toEqual([]);
  });

  test('Should return history in descending order (latest first)', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    
    // Verify ORDER BY clause exists
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY cl.LogTimestamp DESC'),
      ['TEST-2024-001']
    );
  });

  test('Should include client name from clients table', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toHaveProperty('ClientName', 'Test Client');
    
    // Verify JOIN with clients table
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('JOIN clients c ON cs.ClientID = c.ClientID'),
      ['TEST-2024-001']
    );
  });

  test('Should include modified by employee name from master.emp', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toHaveProperty('modified_by_name', 'John Doe (123)');
    
    // Verify LEFT JOIN with emp table for ModifiedBy
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('LEFT JOIN master.emp e ON cl.ModifiedBy = e.emp_id'),
      ['TEST-2024-001']
    );
  });

  test('Should include forwarded to employee name from master.emp', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toHaveProperty('forwarded_to_name', 'John Doe (123)');
    expect(res.body.data[1]).toHaveProperty('forwarded_to_name', 'Jane Smith (456)');
    
    // Verify LEFT JOIN with emp table for ForwardedToUserID
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('LEFT JOIN master.emp f ON cl.ForwardedToUserID = f.emp_id'),
      ['TEST-2024-001']
    );
  });

  test('Should return all call log fields as per schema', async () => {
    pool.query.mockResolvedValueOnce([mockHistoryRows]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    
    const firstLog = res.body.data[0];
    // Check all important fields from calllogs table
    expect(firstLog).toHaveProperty('LogID');
    expect(firstLog).toHaveProperty('CaseID');
    expect(firstLog).toHaveProperty('ForwardedToUserID');
    expect(firstLog).toHaveProperty('ForwardedSeen');
    expect(firstLog).toHaveProperty('ModifiedBy');
    expect(firstLog).toHaveProperty('BuyerSupplierName');
    expect(firstLog).toHaveProperty('CallType');
    expect(firstLog).toHaveProperty('PO_subtype');
    expect(firstLog).toHaveProperty('CallMode');
    expect(firstLog).toHaveProperty('Priority');
    expect(firstLog).toHaveProperty('Status');
    expect(firstLog).toHaveProperty('FollowUpDate');
    expect(firstLog).toHaveProperty('ExpiryDate');
    expect(firstLog).toHaveProperty('RemarksBuyerSupplier');
    expect(firstLog).toHaveProperty('RemarksInternal');
    expect(firstLog).toHaveProperty('IsArchived');
  });

  test('Should handle enum values correctly', async () => {
    const enumValuesRow = [{
      ...mockHistoryRows[0],
      Priority: 'high',
      Status: 'Open',
      PO_subtype: 'SR Raised'
    }];
    
    pool.query.mockResolvedValueOnce([enumValuesRow]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(['high', 'low', 'normal']).toContain(res.body.data[0].Priority);
    expect(['Open', 'Pending_Updates', 'Follow_up', 'Resolved', 'Closed', 'Forwarded', 'Archived'])
      .toContain(res.body.data[0].Status);
  });

  test('Should handle null values for optional fields', async () => {
    const rowWithNulls = [{
      ...mockHistoryRows[0],
      ForwardedToUserID: null,
      PO_subtype: null,
      FollowUpDate: null,
      ExpiryDate: null,
      RemarksBuyerSupplier: null,
      RemarksInternal: null,
      forwarded_to_name: null
    }];
    
    pool.query.mockResolvedValueOnce([rowWithNulls]);
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].ForwardedToUserID).toBeNull();
    expect(res.body.data[0].PO_subtype).toBeNull();
    expect(res.body.data[0].forwarded_to_name).toBeNull();
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .get('/cases/TEST-2024-001/history')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

//transfer case api

describe('Transfer Case API Tests', () => {
  const transferData = {
    caseId: 'TEST-2024-001',
    transferToEmpId: '456'
  };

const mockCurrentCase = {
  CaseID: 'TEST-2024-001',
  BuyerSupplierName: 'Test Supplier',
  CallType: 'PO',
  CallMode: 'Phone',
  Priority: 'high',
  Status: 'Open',
  FollowUpDate: '2024-03-20',
  ExpiryDate: '2024-03-25',
  RemarksBuyerSupplier: 'Test remarks',  // Add this
  RemarksInternal: 'Internal remarks',    // Add this
  ForwardedToUserID: '123',
  ModifiedBy: '123'
};

  const mockEmployee = [{
    emp_id: '456',
    emp_name: 'Jane Smith',
    status: 1
  }];

  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  test('Should return 400 if caseId missing', async () => {
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send({ transferToEmpId: '456' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case ID and Transfer To Employee ID are required');
  });

  test('Should return 400 if transferToEmpId missing', async () => {
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send({ caseId: 'TEST-2024-001' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case ID and Transfer To Employee ID are required');
  });

  test('Should return 403 if user has no permission', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: false,
      message: 'You do not have permission to transfer this case'
    });
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('You do not have permission to transfer this case');
  });

  test('Should return 400 if transfer to employee is invalid or inactive', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    // Mock employee not found
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid or inactive employee ID');
    
    // Verify employee query was called with correct ID
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT emp_id, emp_name, status FROM master.emp WHERE emp_id = ? AND status = 1'),
      ['456']
    );
  });

  test('Should return 404 if case not found', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    // Mock employee found
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock case not found
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case not found');
  });



  test('Should preserve all case details during transfer', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    // Mock employee found
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock current case with all fields
    const detailedCase = {
      ...mockCurrentCase,
      BuyerSupplierName: 'Detailed Supplier',
      CallType: 'NON-PO',
      CallMode: 'Email',
      Priority: 'normal',
      Status: 'In Progress',
      FollowUpDate: '2024-04-01',
      ExpiryDate: '2024-04-05',
      RemarksBuyerSupplier: 'Detailed buyer remarks',
      RemarksInternal: 'Detailed internal remarks'
    };
    
    pool.query.mockResolvedValueOnce([[detailedCase]]);
    
    mockConnection.query.mockResolvedValueOnce([{ insertId: 1000 }]);
    mockConnection.query.mockResolvedValueOnce({});
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(200);
    
    // Verify all fields were preserved in transfer with TransferType 'TRANSFER'
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-001',
        '456',
        'TRANSFER',
        123,
        'Detailed Supplier',
        'NON-PO',
        'Email',
        'normal',
        'In Progress',
        '2024-04-01',
        '2024-04-05',
        'Detailed buyer remarks',
        'Detailed internal remarks'
      ])
    );
  });

  test('Should handle transaction rollback on error', async () => {
    checkCasePermission.mockResolvedValueOnce({
      hasPermission: true,
      message: 'Permission granted'
    });
    
    // Mock employee found
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock current case found
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock insert failure
    mockConnection.query.mockRejectedValueOnce(new Error('Insert failed'));
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while transferring case');
    
    // Verify rollback was called
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle server error', async () => {
    checkCasePermission.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .post('/cases/transfer')
      .set('Authorization', 'Bearer fake-token')
      .send(transferData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while transferring case');
  });
});

//Bull transfer api tests

describe('Bulk Transfer Cases API Tests', () => {
  const bulkTransferData = {
    caseIds: ['TEST-2024-001', 'TEST-2024-002', 'TEST-2024-003', 'TEST-2024-004'],
    transferToEmpId: '456'
  };

  const mockEmployee = [{
    emp_id: '456',
    emp_name: 'Jane Smith',
    status: 1
  }];

  const mockCases = {
    'TEST-2024-001': {
      CaseID: 'TEST-2024-001',
      CurrentOwner: '123',
      ClientID: 1,
      BuyerSupplierName: 'Test Supplier 1',
      CallType: 'PO',
      PO_subtype: 'SR Raised',
      CallMode: 'Phone',
      Priority: 'high',
      Status: 'Open',
      FollowUpDate: '2024-03-20',
      ExpiryDate: '2024-03-25',
      RemarksBuyerSupplier: 'Remarks 1',
      RemarksInternal: 'Internal 1',
      LogID: 1,
      ForwardedToUserID: null,
      ModifiedBy: '123',
      created_at: '2024-03-15 10:30:00'
    },
    'TEST-2024-002': {
      CaseID: 'TEST-2024-002',
      CurrentOwner: '789',
      ClientID: 1,
      BuyerSupplierName: 'Test Supplier 2',
      CallType: 'NON-PO',
      PO_subtype: null,
      CallMode: 'Email',
      Priority: 'normal',
      Status: 'In Progress',
      FollowUpDate: '2024-03-22',
      ExpiryDate: '2024-03-27',
      RemarksBuyerSupplier: 'Remarks 2',
      RemarksInternal: 'Internal 2',
      LogID: 2,
      ForwardedToUserID: null,
      ModifiedBy: '789',
      created_at: '2024-03-16 14:20:00'
    },
    'TEST-2024-003': {
      CaseID: 'TEST-2024-003',
      CurrentOwner: '456',
      ClientID: 1,
      BuyerSupplierName: 'Test Supplier 3',
      CallType: 'PO',
      PO_subtype: 'Helpdesk Raised',
      CallMode: 'Phone',
      Priority: 'low',
      Status: 'Open',
      FollowUpDate: '2024-03-25',
      ExpiryDate: '2024-03-30',
      RemarksBuyerSupplier: 'Remarks 3',
      RemarksInternal: 'Internal 3',
      LogID: 3,
      ForwardedToUserID: '456',
      ModifiedBy: '456',
      created_at: '2024-03-17 09:15:00'
    },
    'TEST-2024-004': {
      CaseID: 'TEST-2024-004',
      CurrentOwner: '111',
      ClientID: 1,
      BuyerSupplierName: 'Test Supplier 4',
      CallType: 'PO',
      PO_subtype: 'Resolved',
      CallMode: 'Phone',
      Priority: 'high',
      Status: 'Open',
      FollowUpDate: '2024-03-26',
      ExpiryDate: '2024-03-31',
      RemarksBuyerSupplier: 'Remarks 4',
      RemarksInternal: 'Internal 4',
      LogID: 4,
      ForwardedToUserID: null,
      ModifiedBy: '111',
      created_at: '2024-03-18 11:45:00'
    }
  };

  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  test('Should return 400 if caseIds missing or empty', async () => {
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send({ transferToEmpId: '456' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case IDs array is required and cannot be empty');
  });

  test('Should return 400 if caseIds is not an array', async () => {
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send({ caseIds: 'not-an-array', transferToEmpId: '456' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case IDs array is required and cannot be empty');
  });

  test('Should return 400 if transferToEmpId missing', async () => {
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send({ caseIds: ['TEST-2024-001'] });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Transfer To Employee ID is required');
  });

  test('Should return 400 if transfer to employee is invalid or inactive', async () => {
    pool.query.mockResolvedValueOnce([[]]); // No employee found
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(bulkTransferData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid or inactive employee ID');
  });

  test('Should bulk transfer cases with mixed results (success, skipped, failed)', async () => {
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check - all cases belong to same client
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection.query for each case
    mockConnection.query
      // Case 1 - found and transferred
      .mockResolvedValueOnce([[mockCases['TEST-2024-001']]]) // SELECT query
      .mockResolvedValueOnce([{ insertId: 1001 }]) // INSERT into calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      // Case 2 - found and transferred
      .mockResolvedValueOnce([[mockCases['TEST-2024-002']]]) // SELECT query
      .mockResolvedValueOnce([{ insertId: 1002 }]) // INSERT into calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      // Case 3 - found but already owned (skipped)
      .mockResolvedValueOnce([[mockCases['TEST-2024-003']]]) // SELECT query
      // Case 4 - not found
      .mockResolvedValueOnce([[]]); // SELECT query - empty
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(bulkTransferData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('2 cases transferred, 1 cases skipped (already owned)');
    expect(res.body.data.totalProcessed).toBe(4);
    expect(res.body.data.successful).toBe(2);
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.failed).toBe(1);
    
    // Verify successful cases have transferType
    expect(res.body.data.details.successful[0]).toHaveProperty('transferType', 'TRANSFER');
  });

  test('Should handle NON-PO cases correctly (PO_subtype null)', async () => {
    const nonPOCase = {
      caseIds: ['TEST-2024-002'],
      transferToEmpId: '456'
    };
    
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection queries
    mockConnection.query
      .mockResolvedValueOnce([[mockCases['TEST-2024-002']]]) // SELECT query
      .mockResolvedValueOnce([{ insertId: 2002 }]) // INSERT into calllogs
      .mockResolvedValueOnce({}); // UPDATE cases
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(nonPOCase);
    
    expect(res.status).toBe(200);
    expect(res.body.data.successful).toBe(1);
    
    // Verify INSERT includes TransferType 'TRANSFER' and PO_subtype null
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-002',
        '456',
        'TRANSFER',
        123,
        'Test Supplier 2',
        'NON-PO',
        null,
        'Email',
        'normal',
        'In Progress',
        '2024-03-22',
        '2024-03-27',
        'Remarks 2',
        'Internal 2'
      ])
    );
  });

  test('Should skip cases already owned by target user', async () => {
    const alreadyOwnedCase = {
      caseIds: ['TEST-2024-003'],
      transferToEmpId: '456'
    };
    
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
    
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection query - case found but already owned
    mockConnection.query
      .mockResolvedValueOnce([[mockCases['TEST-2024-003']]]);
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(alreadyOwnedCase);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No cases transferred. 1 cases are already owned');
    expect(res.body.data.totalProcessed).toBe(1);
    expect(res.body.data.successful).toBe(0);
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.failed).toBe(0);
    
    // Verify that INSERT was NOT called
    const insertCalls = mockConnection.query.mock.calls.filter(call => 
      call[0] && call[0].includes('INSERT INTO calllogs')
    );
    expect(insertCalls.length).toBe(0);
  });

  test('Should handle all cases successful', async () => {
    const allSuccessData = {
      caseIds: ['TEST-2024-001', 'TEST-2024-002'],
      transferToEmpId: '456'
    };
    
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection queries for both cases
    mockConnection.query
      // Case 1
      .mockResolvedValueOnce([[mockCases['TEST-2024-001']]])
      .mockResolvedValueOnce([{ insertId: 3001 }])
      .mockResolvedValueOnce({})
      // Case 2
      .mockResolvedValueOnce([[mockCases['TEST-2024-002']]])
      .mockResolvedValueOnce([{ insertId: 3002 }])
      .mockResolvedValueOnce({});
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(allSuccessData);
    
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('All 2 cases transferred successfully');
    expect(res.body.data.successful).toBe(2);
    expect(res.body.data.skipped).toBe(0);
    expect(res.body.data.failed).toBe(0);
  });

  test('Should handle all cases skipped', async () => {
    const allSkippedData = {
      caseIds: ['TEST-2024-003'],
      transferToEmpId: '456'
    };
    
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection query
    mockConnection.query
      .mockResolvedValueOnce([[mockCases['TEST-2024-003']]]);
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(allSkippedData);
    
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('No cases transferred. 1 cases are already owned');
    expect(res.body.data.successful).toBe(0);
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.failed).toBe(0);
  });

  test('Should handle all cases failed', async () => {
    const allFailedData = {
      caseIds: ['TEST-2024-999', 'TEST-2024-888'],
      transferToEmpId: '456'
    };
    
    // Mock employee check
    pool.query.mockResolvedValueOnce([mockEmployee]);
    
    // Mock client check
    pool.query.mockResolvedValueOnce([[{ clientCount: 1, clientIds: '1' }]]);
    
    // Mock connection queries - both not found
    mockConnection.query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(allFailedData);
    
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('No cases were transferred');
    expect(res.body.data.successful).toBe(0);
    expect(res.body.data.skipped).toBe(0);
    expect(res.body.data.failed).toBe(2);
  });

  test('Should handle server error during employee check', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .post('/cases/Super-admin/Bulktransfer')
      .set('Authorization', 'Bearer fake-token')
      .send(bulkTransferData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while bulk transferring cases');
  });
});
//Get All Call Types API Tests
describe('Get All Call Types API Tests', () => {
  const mockCallTypes = [
    { callType_id: 1, callType: 'PO' },
    { callType_id: 2, callType: 'NON-PO' },
    { callType_id: 3, callType: 'QUERY' },
    { callType_id: 4, callType: 'COMPLAINT' }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return all call types successfully', async () => {
    pool.query.mockResolvedValueOnce([mockCallTypes]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Call types retrieved successfully');
    expect(res.body.count).toBe(4);
    expect(res.body.data).toEqual(mockCallTypes);
    expect(res.body.data[0]).toHaveProperty('callType_id');
    expect(res.body.data[0]).toHaveProperty('callType');
    
    // Verify query was called - check by inspecting the mock calls directly
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('SELECT callType_id, callType');
    expect(queryCall[0]).toContain('FROM calltype');
    expect(queryCall[0]).toContain('ORDER BY callType ASC');
  });

  test('Should return empty array with message when no call types found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No call types found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return call types in ascending order', async () => {
    const unsortedData = [
      { callType_id: 3, callType: 'QUERY' },
      { callType_id: 1, callType: 'PO' },
      { callType_id: 4, callType: 'COMPLAINT' },
      { callType_id: 2, callType: 'NON-PO' }
    ];
    
    pool.query.mockResolvedValueOnce([unsortedData]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(unsortedData);
    
    // Verify ORDER BY clause exists
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('ORDER BY callType ASC');
  });

  test('Should handle database error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database connection failed'));
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while fetching call types');
    expect(res.body.error).toBe('Database connection failed');
  });

  test('Should handle empty response from database', async () => {
    // MySQL returns [[]] for empty result, not [undefined]
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No call types found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return correct count property', async () => {
    pool.query.mockResolvedValueOnce([mockCallTypes]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(4);
    expect(res.body.data.length).toBe(4);
  });

  test('Should handle single call type', async () => {
    const singleType = [{ callType_id: 1, callType: 'PO' }];
    pool.query.mockResolvedValueOnce([singleType]);
    
    const res = await request(app)
      .get('/cases/callTypes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data).toEqual(singleType);
  });
});

//Get All Call Modes API Tests
describe('Get All Call Modes API Tests', () => {
  const mockCallModes = [
    { callMode_id: 1, callMode: 'Phone' },
    { callMode_id: 2, callMode: 'Email' },
    { callMode_id: 3, callMode: 'Chat' },
    { callMode_id: 4, callMode: 'In Person' }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return all call modes successfully', async () => {
    pool.query.mockResolvedValueOnce([mockCallModes]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Call modes retrieved successfully');
    expect(res.body.count).toBe(4);
    expect(res.body.data).toEqual(mockCallModes);
    expect(res.body.data[0]).toHaveProperty('callMode_id');
    expect(res.body.data[0]).toHaveProperty('callMode');
    
    // Verify query was called
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('SELECT callMode_id, callMode');
    expect(queryCall[0]).toContain('FROM callmode');
    expect(queryCall[0]).toContain('ORDER BY callMode ASC');
  });

  test('Should return empty array with message when no call modes found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No call modes found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return call modes in ascending order', async () => {
    const unsortedData = [
      { callMode_id: 3, callMode: 'Chat' },
      { callMode_id: 1, callMode: 'Phone' },
      { callMode_id: 4, callMode: 'In Person' },
      { callMode_id: 2, callMode: 'Email' }
    ];
    
    pool.query.mockResolvedValueOnce([unsortedData]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(unsortedData);
    
    // Verify ORDER BY clause exists
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('ORDER BY callMode ASC');
  });

  test('Should handle database error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database connection failed'));
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while fetching call modes');
    expect(res.body.error).toBe('Database connection failed');
  });

  test('Should handle empty response from database', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No call modes found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return correct count property', async () => {
    pool.query.mockResolvedValueOnce([mockCallModes]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(4);
    expect(res.body.data.length).toBe(4);
  });

  test('Should handle single call mode', async () => {
    const singleMode = [{ callMode_id: 1, callMode: 'Phone' }];
    pool.query.mockResolvedValueOnce([singleMode]);
    
    const res = await request(app)
      .get('/cases/callModes')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data).toEqual(singleMode);
  });
});

describe('Get All Employees API Tests', () => {
  const mockEmployees = [
    {
      emp_id: '123',
      emp_name: 'John Doe',
      emp_email: 'john.doe@example.com',
      status: 1,
      manager: '456',
      module1: 'PO',
      module2: 'NON-PO',
      module3: null,
      module4: null,
      module5: null,
      module6: null,
      flag: 1
    },
    {
      emp_id: '456',
      emp_name: 'Jane Smith',
      emp_email: 'jane.smith@example.com',
      status: 1,
      manager: '789',
      module1: 'QUERY',
      module2: null,
      module3: null,
      module4: null,
      module5: null,
      module6: null,
      flag: 1
    },
    {
      emp_id: '789',
      emp_name: 'Bob Wilson',
      emp_email: 'bob.wilson@example.com',
      status: 0,
      manager: null,
      module1: 'COMPLAINT',
      module2: 'PO',
      module3: 'NON-PO',
      module4: null,
      module5: null,
      module6: null,
      flag: 0
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return all employees successfully', async () => {
    pool.query.mockResolvedValueOnce([mockEmployees]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Employees retrieved successfully');
    expect(res.body.count).toBe(3);
    expect(res.body.data).toEqual(mockEmployees);
    
    // Verify all expected fields are present
    expect(res.body.data[0]).toHaveProperty('emp_id');
    expect(res.body.data[0]).toHaveProperty('emp_name');
    expect(res.body.data[0]).toHaveProperty('emp_email');
    expect(res.body.data[0]).toHaveProperty('status');
    expect(res.body.data[0]).toHaveProperty('manager');
    expect(res.body.data[0]).toHaveProperty('module1');
    expect(res.body.data[0]).toHaveProperty('module2');
    expect(res.body.data[0]).toHaveProperty('module3');
    expect(res.body.data[0]).toHaveProperty('module4');
    expect(res.body.data[0]).toHaveProperty('module5');
    expect(res.body.data[0]).toHaveProperty('module6');
    expect(res.body.data[0]).toHaveProperty('flag');
    
    // Verify query was called correctly - check for parts instead of exact string
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('emp_id');
    expect(queryCall[0]).toContain('emp_name');
    expect(queryCall[0]).toContain('emp_email');
    expect(queryCall[0]).toContain('status');
    expect(queryCall[0]).toContain('manager');
    expect(queryCall[0]).toContain('FROM master.emp');
    expect(queryCall[0]).toContain('ORDER BY emp_name ASC');
  });

  test('Should return empty array with message when no employees found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No employees found');
    expect(res.body.data).toEqual([]);
    expect(res.body.count).toBeUndefined();
  });

  test('Should return employees in ascending order by name', async () => {
    const unsortedData = [
      { ...mockEmployees[1] }, // Jane Smith
      { ...mockEmployees[2] }, // Bob Wilson
      { ...mockEmployees[0] }  // John Doe
    ];
    
    pool.query.mockResolvedValueOnce([unsortedData]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(unsortedData);
    
    // Verify ORDER BY clause exists
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('ORDER BY emp_name ASC');
  });

  test('Should include both active and inactive employees', async () => {
    const mixedStatusEmployees = [
      { ...mockEmployees[0], status: 1 }, // active
      { ...mockEmployees[1], status: 1 }, // active
      { ...mockEmployees[2], status: 0 }  // inactive
    ];
    
    pool.query.mockResolvedValueOnce([mixedStatusEmployees]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(3);
    
    const activeCount = res.body.data.filter(emp => emp.status === 1).length;
    const inactiveCount = res.body.data.filter(emp => emp.status === 0).length;
    
    expect(activeCount).toBe(2);
    expect(inactiveCount).toBe(1);
  });

  test('Should handle null values for optional fields', async () => {
    const employeesWithNulls = [{
      emp_id: '999',
      emp_name: 'Test User',
      emp_email: 'test@example.com',
      status: 1,
      manager: null,
      module1: null,
      module2: null,
      module3: null,
      module4: null,
      module5: null,
      module6: null,
      flag: null
    }];
    
    pool.query.mockResolvedValueOnce([employeesWithNulls]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].manager).toBeNull();
    expect(res.body.data[0].module1).toBeNull();
    expect(res.body.data[0].flag).toBeNull();
  });

  test('Should handle database error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database connection failed'));
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while fetching employees');
    expect(res.body.error).toBe('Database connection failed');
  });

  test('Should handle empty response from database', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No employees found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return correct count property', async () => {
    pool.query.mockResolvedValueOnce([mockEmployees]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(3);
    expect(res.body.data.length).toBe(3);
  });

  test('Should handle single employee', async () => {
    const singleEmployee = [mockEmployees[0]];
    pool.query.mockResolvedValueOnce([singleEmployee]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data).toEqual(singleEmployee);
  });

  test('Should return module fields with correct aliases', async () => {
    pool.query.mockResolvedValueOnce([mockEmployees]);
    
    const res = await request(app)
      .get('/cases/employees')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    
    // Check that module fields have the correct alias names
    expect(res.body.data[0]).toHaveProperty('module1');
    expect(res.body.data[0]).toHaveProperty('module2');
    expect(res.body.data[0]).toHaveProperty('module3');
    expect(res.body.data[0]).toHaveProperty('module4');
    expect(res.body.data[0]).toHaveProperty('module5');
    expect(res.body.data[0]).toHaveProperty('module6');
    
    // Verify the query used the correct aliases - check by inspecting call
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('m1 as module1');
    expect(queryCall[0]).toContain('m2 as module2');
    expect(queryCall[0]).toContain('m3 as module3');
    expect(queryCall[0]).toContain('m4 as module4');
    expect(queryCall[0]).toContain('m5 as module5');
    expect(queryCall[0]).toContain('m6 as module6');
  });
});

describe('Get All Clients API Tests', () => {
  const mockClients = [
    {
      ClientID: 1,
      ClientName: 'Test Client 1',
      Client_shortForm: 'TC1',
      created_at: '2024-01-15 10:30:00',
      updated_at: '2024-01-15 10:30:00'
    },
    {
      ClientID: 2,
      ClientName: 'Test Client 2',
      Client_shortForm: 'TC2',
      created_at: '2024-02-20 14:45:00',
      updated_at: '2024-02-21 09:15:00'
    },
    {
      ClientID: 3,
      ClientName: 'Test Client 3',
      Client_shortForm: 'TC3',
      created_at: '2024-03-10 08:20:00',
      updated_at: '2024-03-12 11:30:00'
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return all clients successfully', async () => {
    pool.query.mockResolvedValueOnce([mockClients]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Clients retrieved successfully');
    expect(res.body.count).toBe(3);
    expect(res.body.data).toEqual(mockClients);
    
    // Verify all expected fields are present
    expect(res.body.data[0]).toHaveProperty('ClientID');
    expect(res.body.data[0]).toHaveProperty('ClientName');
    expect(res.body.data[0]).toHaveProperty('Client_shortForm');
    expect(res.body.data[0]).toHaveProperty('created_at');
    expect(res.body.data[0]).toHaveProperty('updated_at');
    
    // Verify query was called correctly
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('SELECT');
    expect(queryCall[0]).toContain('ClientID');
    expect(queryCall[0]).toContain('ClientName');
    expect(queryCall[0]).toContain('Client_shortForm');
    expect(queryCall[0]).toContain('DATE_FORMAT(created_at');
    expect(queryCall[0]).toContain('DATE_FORMAT(updated_at');
    expect(queryCall[0]).toContain('FROM clients');
    expect(queryCall[0]).toContain('ORDER BY ClientID ASC');
  });

  test('Should return empty array with message when no clients found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No clients found');
    expect(res.body.data).toEqual([]);
    expect(res.body.count).toBeUndefined();
  });

  test('Should return clients in ascending order by ClientID', async () => {
    const unsortedData = [
      { ...mockClients[2] }, // ClientID 3
      { ...mockClients[0] }, // ClientID 1
      { ...mockClients[1] }  // ClientID 2
    ];
    
    pool.query.mockResolvedValueOnce([unsortedData]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(unsortedData);
    
    // Verify ORDER BY clause exists
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('ORDER BY ClientID ASC');
  });

  test('Should handle database error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database connection failed'));
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error while fetching clients');
    expect(res.body.error).toBe('Database connection failed');
  });

  test('Should handle empty response from database', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('No clients found');
    expect(res.body.data).toEqual([]);
  });

  test('Should return correct count property', async () => {
    pool.query.mockResolvedValueOnce([mockClients]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(3);
    expect(res.body.data.length).toBe(3);
  });

  test('Should handle single client', async () => {
    const singleClient = [mockClients[0]];
    pool.query.mockResolvedValueOnce([singleClient]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data).toEqual(singleClient);
  });

  test('Should format dates correctly', async () => {
    const clientsWithDates = [{
      ClientID: 1,
      ClientName: 'Test Client',
      Client_shortForm: 'TC',
      created_at: '2024-01-15 10:30:00',
      updated_at: '2024-01-15 10:30:00'
    }];
    
    pool.query.mockResolvedValueOnce([clientsWithDates]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].created_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(res.body.data[0].updated_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    
    // Verify DATE_FORMAT was used in query
    expect(pool.query).toHaveBeenCalledTimes(1);
    const queryCall = pool.query.mock.calls[0];
    expect(queryCall[0]).toContain('DATE_FORMAT(created_at');
    expect(queryCall[0]).toContain('DATE_FORMAT(updated_at');
  });

  test('Should handle null dates', async () => {
    const clientsWithNullDates = [{
      ClientID: 1,
      ClientName: 'Test Client',
      Client_shortForm: 'TC',
      created_at: null,
      updated_at: null
    }];
    
    pool.query.mockResolvedValueOnce([clientsWithNullDates]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].created_at).toBeNull();
    expect(res.body.data[0].updated_at).toBeNull();
  });

  test('Should handle special characters in client names', async () => {
    const clientsWithSpecialChars = [{
      ClientID: 1,
      ClientName: "Test & Co. (Client) [2024]",
      Client_shortForm: "T&C",
      created_at: '2024-01-15 10:30:00',
      updated_at: '2024-01-15 10:30:00'
    }];
    
    pool.query.mockResolvedValueOnce([clientsWithSpecialChars]);
    
    const res = await request(app)
      .get('/cases/getAllClients')
      .set('Authorization', 'Bearer fake-token');
    
    expect(res.status).toBe(200);
    expect(res.body.data[0].ClientName).toBe("Test & Co. (Client) [2024]");
    expect(res.body.data[0].Client_shortForm).toBe("T&C");
  });
});