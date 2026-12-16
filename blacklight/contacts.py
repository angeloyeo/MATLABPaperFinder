"""Correspondence addresses published in article metadata or correspondence notes."""
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

EMAIL = re.compile(r'[A-Za-z0-9.!#$%&\'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+')


def normalized(value):
    return re.sub(r'[^a-z0-9]', '', value.casefold())


def xml_contacts(raw, source_url):
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    for node in root.iter():
        node.tag = node.tag.rsplit('}', 1)[-1]
    notes = {node.get('id'): node for node in root.iter()
             if node.get('id') and (node.tag == 'corresp' or node.get('fn-type') == 'corresp')}
    contacts = []
    for author in root.iter('contrib'):
        if author.get('contrib-type') != 'author':
            continue
        name = ' '.join(filter(None, [author.findtext('name/given-names'), author.findtext('name/surname')]))
        references = [node.get('rid') for node in author.iter('xref') if node.get('ref-type') == 'corresp']
        addresses = []
        for reference in references:
            for ref_id in (reference or '').split():
                note = notes.get(ref_id)
                if note is not None:
                    values = [email.text or '' for email in note.iter('email')]
                    owners = [a for a in root.iter('contrib') if any(ref_id in (x.get('rid') or '').split() for x in a.iter('xref'))]
                    if len(owners) <= 1 or len(set(values)) <= 1:
                        addresses.extend(values)
        if author.get('corresp') == 'yes':
            addresses.extend(email.text or '' for email in author.iter('email'))
        for address in addresses:
            for match in EMAIL.findall(address):
                contacts.append({'name': name, 'email': match, 'source_url': source_url})
    return unique(contacts)


class CorrespondenceHTML(HTMLParser):
    def __init__(self, corresponding_names):
        super().__init__()
        self.names = corresponding_names
        self.author = ''
        self.block = None
        self.contacts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            name = attrs.get('name', '').lower()
            if name == 'citation_author':
                self.author = attrs.get('content', '')
            elif name == 'citation_author_email' and any(normalized(self.author) == normalized(n) for n in self.names):
                self.add(self.author, attrs.get('content', ''))
        if tag == 'p' and self.block is None:
            self.block = []
        if self.block is not None and tag == 'a' and attrs.get('href', '').startswith('mailto:'):
            self.block.append(' ' + attrs['href'][7:].split('?')[0] + ' ')

    def handle_data(self, data):
        if self.block is not None:
            self.block.append(data)

    def handle_endtag(self, tag):
        if tag != 'p' or self.block is None:
            return
        text = ' '.join(self.block)
        self.block = None
        if not re.search(r'correspond(?:ence|ing)', text, re.I):
            return
        names = [name for name in self.names if normalized(name) in normalized(text)]
        if len(names) > 1 and len(set(EMAIL.findall(text))) > 1:
            return
        if len(self.names) == 1 and not names:
            names = self.names
        for name in names:
            self.add(name, text)

    def add(self, name, value):
        for email in EMAIL.findall(value):
            self.contacts.append({'name': name, 'email': email})


def unique(contacts):
    seen = set()
    output = []
    for contact in contacts:
        key = (contact['name'], contact['email'].lower())
        if key not in seen:
            seen.add(key)
            output.append(contact)
    return output


def html_contacts(raw, names, source_url):
    parser = CorrespondenceHTML(names)
    parser.feed(raw)
    return unique([dict(contact, source_url=source_url) for contact in parser.contacts])
