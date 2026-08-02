import os
import re

files_to_process = [
    'src/features/cms/pages/SessionsCMS.tsx',
    'src/features/cms/pages/ScheduleCMS.tsx',
    'src/features/cms/pages/QACMS.tsx',
    'src/features/cms/pages/DocumentsCMS.tsx',
    'src/features/cms/pages/ClubsCMS.tsx',
    'src/features/cms/pages/AttendanceCMS.tsx'
]

for file_path in files_to_process:
    full_path = os.path.join('c:/Users/sarth/Desktop/SU INDUCTION APP/SiliconInduction/web', file_path)
    if not os.path.exists(full_path): continue
    
    with open(full_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # We can match from 'const mock[A-Za-z0-9_]* = \[' up to '];'
    content = re.sub(r'const mock[A-Za-z0-9_]* = \[[\s\S]*?\];', '', content)
    
    # Remove console.warn about mock data
    content = re.sub(r'console\.warn\([\'\"]Could not fetch.*?using mock data\.[\'\"]\);', '', content)
    
    # Replace setXYZ(mockXYZ) with setXYZ([])
    content = re.sub(r'set([A-Za-z0-9_]*)\(mock[A-Za-z0-9_]*\);', r'set\1([]);', content)
    
    # Fix fallback push: else setXYZ([...xyz, { id: Date.now(), ...formData }]); // Fallback
    content = re.sub(r'else set([A-Za-z0-9_]*)\(\[\.\.\.[A-Za-z0-9_]*, \{ id: (Date\.now\(\)|[\'a-z-0-9]*), \.\.\.formData \}\]\);.*', r'', content)
    
    # Fix DocumentsCMS id startsWith mock- check
    content = content.replace("if (typeof id === 'string' && !id.startsWith('mock-') && id !== '') { // UUID check roughly", "if (typeof id === 'string' && id !== '') {")
    content = content.replace("if (typeof editingDoc.id === 'string' && !editingDoc.id.startsWith('mock-')) {", "if (typeof editingDoc.id === 'string' && editingDoc.id !== '') {")
    
    # Fix AttendanceCMS
    content = content.replace("if (!String(id).startsWith('mock-')) { // assuming mock ids are numbers and real are UUIDs", "if (String(id) !== '') {")
    
    with open(full_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f'Processed {file_path}')
