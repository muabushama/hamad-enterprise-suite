import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:hamad_hr_mobile/models/employee.dart';

class HrRepository {
  HrRepository([FirebaseFirestore? firestore])
      : _db = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _db;

  static const employees = 'employees';
  static const attendance = 'attendance_records';
  static const leaves = 'leave_requests';
  static const payroll = 'payroll_lines';
  static const tasks = 'tasks';
  static const locations = 'work_locations';
  static const messages = 'messages';
  static const departments = 'departments';
  static const shifts = 'shifts';
  static const hrStaff = 'hr_staff';
  static const hrPolicyDoc = 'settings/hr_policy';

  DocumentReference<Map<String, dynamic>> get _hrPolicyRef =>
      _db.doc(hrPolicyDoc);

  Stream<DocumentSnapshot<Map<String, dynamic>>> hrPolicyStream() {
    return _hrPolicyRef.snapshots();
  }

  Stream<List<Map<String, dynamic>>> departmentsStream() {
    return _db.collection(departments).limit(300).snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort(
        (a, b) => '${a['name'] ?? ''}'.compareTo('${b['name'] ?? ''}'),
      );
      return list;
    });
  }

  Future<String> addDepartment({
    required String name,
    String? parentId,
  }) async {
    final doc = _db.collection(departments).doc();
    await doc.set({
      'name': name,
      'parentId': parentId,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Stream<List<Map<String, dynamic>>> shiftsStream() {
    return _db.collection(shifts).limit(100).snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort(
        (a, b) => '${a['name'] ?? ''}'.compareTo('${b['name'] ?? ''}'),
      );
      return list;
    });
  }

  Future<String> addShift({
    required String name,
    required String startTime,
    required String endTime,
  }) async {
    final doc = _db.collection(shifts).doc();
    await doc.set({
      'name': name,
      'startTime': startTime,
      'endTime': endTime,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Stream<List<Map<String, dynamic>>> hrStaffStream() {
    return _db.collection(hrStaff).limit(100).snapshots().map(
          (s) => s.docs.map((d) => {...d.data(), 'id': d.id}).toList(),
        );
  }

  Stream<Employee?> employeeStream(String employeeId) {
    return _db.collection(employees).doc(employeeId).snapshots().map((d) {
      if (!d.exists || d.data() == null) return null;
      return Employee.fromDoc(d.id, d.data()!);
    });
  }

  Future<void> updateEmployee(String id, Map<String, dynamic> patch) async {
    await _db.collection(employees).doc(id).update({
      ...patch,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Stream<List<Employee>> employeesStream() {
    return _db.collection(employees).limit(500).snapshots().map((s) {
      final list =
          s.docs.map((d) => Employee.fromDoc(d.id, d.data())).toList();
      list.sort((a, b) => a.name.compareTo(b.name));
      return list;
    });
  }

  Future<String> addEmployee(Employee e) async {
    final doc = _db.collection(employees).doc();
    await doc.set({
      ...e.toCreateMap(),
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Future<void> deleteEmployee(String id) async {
    await _db.collection(employees).doc(id).delete();
  }

  Future<void> updatePayrollLine(String id, Map<String, dynamic> patch) async {
    await _db.collection(payroll).doc(id).update({
      ...patch,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> deletePayrollLine(String id) async {
    await _db.collection(payroll).doc(id).delete();
  }

  Future<void> addManualAttendance({
    required String employeeId,
    required String employeeName,
    required String date,
    required Timestamp checkIn,
    Timestamp? checkOut,
  }) async {
    final id = '$employeeId-$date';
    await _db.collection(attendance).doc(id).set({
      'employeeId': employeeId,
      'employeeName': employeeName,
      'date': date,
      'checkIn': checkIn,
      if (checkOut != null) 'checkOut': checkOut,
      'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  Future<void> updateAttendance(String id, Map<String, dynamic> patch) async {
    await _db.collection(attendance).doc(id).update({
      ...patch,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> deleteAttendance(String id) async {
    await _db.collection(attendance).doc(id).delete();
  }

  Stream<List<Map<String, dynamic>>> attendanceStream({String? forEmployeeId}) {
    Query<Map<String, dynamic>> q = _db.collection(attendance);
    if (forEmployeeId != null && forEmployeeId.isNotEmpty) {
      q = q.where('employeeId', isEqualTo: forEmployeeId);
    } else {
      q = q.limit(120);
    }
    return q.snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort((a, b) => '${b['date']}'.compareTo('${a['date']}'));
      return list.take(80).toList();
    });
  }

  Future<void> clockIn({
    required String employeeId,
    required String employeeName,
  }) async {
    final today = _todayId();
    await _db.collection(attendance).add({
      'employeeId': employeeId,
      'employeeName': employeeName,
      'date': today,
      'checkIn': FieldValue.serverTimestamp(),
      'checkOut': null,
    });
  }

  Future<void> clockOut(String recordId) async {
    await _db.collection(attendance).doc(recordId).update({
      'checkOut': FieldValue.serverTimestamp(),
    });
  }

  String _todayId() {
    final n = DateTime.now();
    return '${n.year}-${n.month.toString().padLeft(2, '0')}-${n.day.toString().padLeft(2, '0')}';
  }

  Stream<List<Map<String, dynamic>>> leavesStream({String? forEmployeeId}) {
    Query<Map<String, dynamic>> q = _db.collection(leaves);
    if (forEmployeeId != null && forEmployeeId.isNotEmpty) {
      q = q.where('employeeId', isEqualTo: forEmployeeId);
    } else {
      q = q.limit(120);
    }
    return q.snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      int ts(Map<String, dynamic> m) {
        final c = m['createdAt'];
        if (c is Timestamp) return c.millisecondsSinceEpoch;
        return 0;
      }

      list.sort((a, b) => ts(b).compareTo(ts(a)));
      return list.take(60).toList();
    });
  }

  Future<void> submitLeave({
    required String employeeId,
    required String employeeName,
    required String fromDate,
    required String toDate,
    required String reason,
    String leaveType = 'annual',
    bool isPaid = true,
    int? days,
    String? createdByUid,
  }) async {
    await _db.collection(leaves).add({
      'employeeId': employeeId,
      'employeeName': employeeName,
      'fromDate': fromDate,
      'toDate': toDate,
      'reason': reason,
      'leaveType': leaveType,
      'isPaid': isPaid,
      if (days != null) 'days': days,
      'status': 'pending',
      'createdByUid': createdByUid,
      'createdAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> updateLeave(String id, Map<String, dynamic> patch) async {
    await _db.collection(leaves).doc(id).update({
      ...patch,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> deleteLeave(String id) async {
    await _db.collection(leaves).doc(id).delete();
  }

  Future<void> setLeaveStatus(String leaveId, String status) async {
    await _db.collection(leaves).doc(leaveId).update({
      'status': status,
      'reviewedAt': FieldValue.serverTimestamp(),
    });
  }

  // ───────── Holidays / seasonal leaves ─────────
  Stream<List<Map<String, dynamic>>> holidaysStream() {
    return _db.collection('holidays').limit(100).snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort(
          (a, b) => '${a['fromDate'] ?? ''}'.compareTo('${b['fromDate'] ?? ''}'));
      return list;
    });
  }

  Future<void> upsertHoliday({
    String? id,
    required String name,
    required String fromDate,
    required String toDate,
    required int days,
    required double salaryMultiplier,
    String type = 'public',
  }) async {
    final ref = id == null
        ? _db.collection('holidays').doc()
        : _db.collection('holidays').doc(id);
    await ref.set({
      'name': name,
      'fromDate': fromDate,
      'toDate': toDate,
      'days': days,
      'salaryMultiplier': salaryMultiplier,
      'type': type,
      'updatedAt': FieldValue.serverTimestamp(),
      if (id == null) 'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  Future<void> deleteHoliday(String id) async {
    await _db.collection('holidays').doc(id).delete();
  }

  Stream<List<Map<String, dynamic>>> payrollStream({String? forEmployeeId}) {
    Query<Map<String, dynamic>> q = _db.collection(payroll);
    if (forEmployeeId != null && forEmployeeId.isNotEmpty) {
      q = q.where('employeeId', isEqualTo: forEmployeeId);
    } else {
      q = q.limit(120);
    }
    return q.snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort((a, b) => '${b['month']}'.compareTo('${a['month']}'));
      return list.take(40).toList();
    });
  }

  Stream<List<Map<String, dynamic>>> tasksStream({String? forEmployeeId}) {
    Query<Map<String, dynamic>> q = _db.collection(tasks);
    if (forEmployeeId != null && forEmployeeId.isNotEmpty) {
      q = q.where('assignedToEmployeeIds', arrayContains: forEmployeeId);
    } else {
      q = q.limit(120);
    }
    return q.snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort((a, b) => '${a['dueDate']}'.compareTo('${b['dueDate']}'));
      return list.take(80).toList();
    });
  }

  Future<void> updateTaskStatus(String taskId, String status) async {
    await _db.collection(tasks).doc(taskId).update({
      'status': status,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<String> createTask({
    required String title,
    required String assignedToEmployeeId,
    required String assignedToEmployeeName,
    List<String>? assignedToEmployeeIds,
    List<String>? assignedToEmployeeNames,
    String description = '',
    String dueDate = '',
    String priority = 'normal',
    String? createdByUid,
    String? createdByName,
  }) async {
    final doc = _db.collection(tasks).doc();
    await doc.set({
      'title': title,
      'description': description,
      'assignedToEmployeeId': assignedToEmployeeId,
      'assignedToEmployeeName': assignedToEmployeeName,
      'assignedToEmployeeIds': assignedToEmployeeIds ?? [assignedToEmployeeId],
      'assignedToEmployeeNames':
          assignedToEmployeeNames ?? [assignedToEmployeeName],
      'dueDate': dueDate,
      'priority': priority,
      'status': 'open',
      'createdByUid': createdByUid,
      'createdByName': createdByName,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Future<String> addLocation({
    required String name,
    String address = '',
    String notes = '',
  }) async {
    final doc = _db.collection(locations).doc();
    await doc.set({
      'name': name,
      'address': address,
      'notes': notes,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Future<String> addPayrollLine({
    required String employeeId,
    required String employeeName,
    required String month,
    required String amount,
    String currency = 'EGP',
    String baseSalary = '',
    String allowances = '',
    String incentives = '',
    String deductions = '',
    String netAmount = '',
    String status = 'active',
    String notes = '',
  }) async {
    final doc = _db.collection(payroll).doc();
    await doc.set({
      'employeeId': employeeId,
      'employeeName': employeeName,
      'month': month,
      'amount': amount,
      'currency': currency,
      'baseSalary': baseSalary,
      'allowances': allowances,
      'incentives': incentives,
      'deductions': deductions,
      'netAmount': netAmount,
      'status': status,
      'notes': notes,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return doc.id;
  }

  Stream<List<Map<String, dynamic>>> locationsStream() {
    return _db.collection(locations).limit(200).snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      list.sort(
        (a, b) => '${a['name'] ?? ''}'.compareTo('${b['name'] ?? ''}'),
      );
      return list;
    });
  }

  Stream<List<Map<String, dynamic>>> messagesStream() {
    return _db.collection(messages).limit(80).snapshots().map((s) {
      final list = s.docs.map((d) => {...d.data(), 'id': d.id}).toList();
      int ts(Map<String, dynamic> m) {
        final c = m['createdAt'];
        if (c is Timestamp) return c.millisecondsSinceEpoch;
        return 0;
      }

      list.sort((a, b) => ts(b).compareTo(ts(a)));
      return list.take(50).toList();
    });
  }

  Future<void> sendMessage({
    required String authorName,
    required String body,
    String? authorUid,
  }) async {
    await _db.collection(messages).add({
      'authorUid': authorUid,
      'authorName': authorName,
      'body': body,
      'createdAt': FieldValue.serverTimestamp(),
    });
  }
}
