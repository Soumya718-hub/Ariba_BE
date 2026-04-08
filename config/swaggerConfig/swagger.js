const swaggerJSDoc = require("swagger-jsdoc");
const path = require("node:path");
 
const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Ariba",
      description: "API Documentation",
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      }
    }
  
    //  servers: [
    //   {
    //     url: process.env.BASE_URL || "http://localhost:5000/api",
    //     description: process.env.NODE_ENV === "production"
    //       ? "Production Server"
    //       : "Local Server",
    //   },
    // ],
  },
 
  apis: [
    path.join(__dirname, "../../routes/**/*.js"),
    path.join(__dirname, "../../controllers/**/*.js"),

  ],
};
 
module.exports = swaggerJSDoc(swaggerOptions);