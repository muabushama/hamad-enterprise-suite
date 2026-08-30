class Employee {
  final String id;
  final String name;
  final String department;
  final String position;
  final String phone;
  final String salary;
  final String status;
  final String? loginEmail;
  final String? joinDate;
  final String? shiftId;
  final String? shiftName;
  final String? maritalStatus;
  final String? spouseName;
  final int childrenCount;
  final String? emergencyContactName;
  final String? emergencyContactPhone;
  final List<Map<String, dynamic>> familyMembers;

  Employee({
    required this.id,
    required this.name,
    required this.department,
    required this.position,
    this.phone = '',
    this.salary = '',
    this.status = 'active',
    this.loginEmail,
    this.joinDate,
    this.shiftId,
    this.shiftName,
    this.maritalStatus,
    this.spouseName,
    this.childrenCount = 0,
    this.emergencyContactName,
    this.emergencyContactPhone,
    this.familyMembers = const [],
  });

  factory Employee.fromDoc(String id, Map<String, dynamic> m) {
    return Employee(
      id: id,
      name: (m['name'] as String?) ?? '',
      department: (m['department'] as String?) ?? '',
      position: (m['position'] as String?) ?? '',
      phone: (m['phone'] as String?) ?? '',
      salary: (m['salary']?.toString()) ?? '',
      status: (m['status'] as String?) ?? 'active',
      loginEmail: m['loginEmail'] as String?,
      joinDate: m['joinDate'] as String?,
      shiftId: m['shiftId'] as String?,
      shiftName: m['shiftName'] as String?,
      maritalStatus: m['maritalStatus'] as String?,
      spouseName: m['spouseName'] as String?,
      childrenCount: (m['childrenCount'] as num?)?.toInt() ?? 0,
      emergencyContactName: m['emergencyContactName'] as String?,
      emergencyContactPhone: m['emergencyContactPhone'] as String?,
      familyMembers: (m['familyMembers'] as List?)
              ?.whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList() ??
          const [],
    );
  }

  Map<String, dynamic> toCreateMap() => {
        'name': name,
        'department': department,
        'position': position,
        'phone': phone,
        'salary': salary,
        'status': status,
        if (shiftId != null) 'shiftId': shiftId,
        if (shiftName != null) 'shiftName': shiftName,
        if (maritalStatus != null) 'maritalStatus': maritalStatus,
        if (spouseName != null) 'spouseName': spouseName,
        'childrenCount': childrenCount,
        if (emergencyContactName != null)
          'emergencyContactName': emergencyContactName,
        if (emergencyContactPhone != null)
          'emergencyContactPhone': emergencyContactPhone,
        if (familyMembers.isNotEmpty) 'familyMembers': familyMembers,
      };
}
