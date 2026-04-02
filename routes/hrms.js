const express = require("express");
const router = express.Router();

const {
    getToken,
    getAllAhanaEmplist,
} = require("../controllers/hrms");

router.post("/getAllAhanaEmplist", getAllAhanaEmplist);
router.post("/getToken", getToken);


module.exports = router;