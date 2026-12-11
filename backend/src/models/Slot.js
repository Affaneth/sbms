const mongoose = require("mongoose");

const slotSchema = new mongoose.Schema({
  resource: {
    type: String,
    required: true
  },
  startTime: {
    type: Date,
    required: true
  },
  endTime: {
    type: Date,
    required: true
  },
  status: {
    type: String,
    enum: ["AVAILABLE", "BOOKED", "BLOCKED"],
    default: "AVAILABLE"
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  }
}, { timestamps: true });

slotSchema.pre("validate", function () {
  if (this.startTime && this.endTime &&
      this.endTime <= this.startTime) {
    this.invalidate("endTime", "End time must be after start time");
  }
});

module.exports = mongoose.model("Slot", slotSchema);