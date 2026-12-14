//! Reading GGUF model files: the header, its metadata, and the tensors.

use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    F32,
    F16,
    Q4_0,
    Q8_0,
}

impl Kind {
    fn from_id(id: u32) -> Option<Self> {
        match id {
            0 => Some(Kind::F32),
            1 => Some(Kind::F16),
            2 => Some(Kind::Q4_0),
            8 => Some(Kind::Q8_0),
            _ => None,
        }
    }

    fn bytes_for(self, elements: usize) -> usize {
        match self {
            Kind::F32 => elements * 4,
            Kind::F16 => elements * 2,
            Kind::Q4_0 => elements / 32 * 18,
            Kind::Q8_0 => elements / 32 * 34,
        }
    }

    fn block_size(self) -> usize {
        match self {
            Kind::Q4_0 | Kind::Q8_0 => 32,
            Kind::F32 | Kind::F16 => 1,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Tensor {
    pub kind: Kind,
    pub dims: Vec<usize>,
    pub start: usize,
    pub len: usize,
}

impl Tensor {
    pub fn rows(&self) -> usize {
        self.dims.get(1).copied().unwrap_or(1)
    }

    pub fn cols(&self) -> usize {
        self.dims[0]
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Meta {
    Int(i64),
    Float(f32),
    Text(String),
    Ints(Vec<i64>),
    Texts(Vec<String>),
    Floats(Vec<f32>),
    Other,
}

pub struct Gguf {
    pub data: Vec<u8>,
    pub meta: HashMap<String, Meta>,
    pub tensors: HashMap<String, Tensor>,
}

impl Gguf {
    pub fn int(&self, key: &str) -> Option<i64> {
        match self.meta.get(key)? {
            Meta::Int(v) => Some(*v),
            _ => None,
        }
    }

    pub fn float(&self, key: &str) -> Option<f32> {
        match self.meta.get(key)? {
            Meta::Float(v) => Some(*v),
            _ => None,
        }
    }

    pub fn texts(&self, key: &str) -> Option<&[String]> {
        match self.meta.get(key)? {
            Meta::Texts(v) => Some(v),
            _ => None,
        }
    }

    pub fn meta_text(&self, key: &str) -> Option<String> {
        match self.meta.get(key)? {
            Meta::Text(v) => Some(v.clone()),
            _ => None,
        }
    }

    pub fn tensor(&self, name: &str) -> Result<(&Tensor, &[u8]), String> {
        let tensor = self
            .tensors
            .get(name)
            .ok_or_else(|| format!("the model has no {name}"))?;
        let end = tensor
            .start
            .checked_add(tensor.len)
            .filter(|end| *end <= self.data.len())
            .ok_or_else(|| "a tensor reaches past the end of the file".to_string())?;
        Ok((tensor, &self.data[tensor.start..end]))
    }
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let end = self
            .pos
            .checked_add(n)
            .filter(|end| *end <= self.data.len())
            .ok_or_else(|| "the model file ends early".to_string())?;
        let slice = &self.data[self.pos..end];
        self.pos = end;
        Ok(slice)
    }

    fn u8(&mut self) -> Result<u8, String> {
        Ok(self.take(1)?[0])
    }

    fn u16(&mut self) -> Result<u16, String> {
        Ok(u16::from_le_bytes(self.take(2)?.try_into().unwrap()))
    }

    fn u32(&mut self) -> Result<u32, String> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }

    fn u64(&mut self) -> Result<u64, String> {
        Ok(u64::from_le_bytes(self.take(8)?.try_into().unwrap()))
    }

    fn string(&mut self) -> Result<String, String> {
        let len = self.u64()? as usize;
        Ok(String::from_utf8_lossy(self.take(len)?).into_owned())
    }

    fn value(&mut self, kind: u32) -> Result<Meta, String> {
        Ok(match kind {
            0 => Meta::Int(self.u8()? as i64),
            1 => Meta::Int(self.u8()? as i8 as i64),
            2 => Meta::Int(self.u16()? as i64),
            3 => Meta::Int(self.u16()? as i16 as i64),
            4 => Meta::Int(self.u32()? as i64),
            5 => Meta::Int(self.u32()? as i32 as i64),
            6 => Meta::Float(f32::from_bits(self.u32()?)),
            7 => Meta::Int(self.u8()? as i64),
            8 => Meta::Text(self.string()?),
            9 => {
                let item = self.u32()?;
                let count = self.u64()? as usize;
                match item {
                    4 | 5 => {
                        let mut values = Vec::with_capacity(count.min(1 << 16));
                        for _ in 0..count {
                            match self.value(item)? {
                                Meta::Int(v) => values.push(v),
                                _ => return Err("a metadata list changed type".to_string()),
                            }
                        }
                        Meta::Ints(values)
                    }
                    6 => {
                        let mut values = Vec::with_capacity(count.min(1 << 16));
                        for _ in 0..count {
                            match self.value(item)? {
                                Meta::Float(v) => values.push(v),
                                _ => return Err("a metadata list changed type".to_string()),
                            }
                        }
                        Meta::Floats(values)
                    }
                    8 => {
                        let mut values = Vec::with_capacity(count.min(1 << 16));
                        for _ in 0..count {
                            match self.value(item)? {
                                Meta::Text(v) => values.push(v),
                                _ => return Err("a metadata list changed type".to_string()),
                            }
                        }
                        Meta::Texts(values)
                    }
                    other => {
                        for _ in 0..count {
                            self.value(other)?;
                        }
                        Meta::Other
                    }
                }
            }
            10 => Meta::Int(self.u64()? as i64),
            11 => Meta::Int(self.u64()? as i64),
            12 => Meta::Float(f64::from_bits(self.u64()?) as f32),
            other => return Err(format!("unknown metadata type {other}")),
        })
    }
}

fn align(value: usize, to: usize) -> usize {
    value.div_ceil(to) * to
}

pub fn read(bytes: Vec<u8>) -> Result<Gguf, String> {
    let mut reader = Reader {
        data: &bytes,
        pos: 0,
    };
    if reader.take(4)? != b"GGUF" {
        return Err("this is not a GGUF model file".to_string());
    }
    let version = reader.u32()?;
    if version < 2 {
        return Err(format!("GGUF version {version} is too old"));
    }
    let tensor_count = reader.u64()? as usize;
    let meta_count = reader.u64()? as usize;

    let mut meta = HashMap::new();
    for _ in 0..meta_count {
        let key = reader.string()?;
        let kind = reader.u32()?;
        meta.insert(key, reader.value(kind)?);
    }

    let alignment = match meta.get("general.alignment") {
        Some(Meta::Int(v)) if *v > 0 => *v as usize,
        _ => 32,
    };

    let mut infos = Vec::with_capacity(tensor_count.min(1 << 14));
    for _ in 0..tensor_count {
        let name = reader.string()?;
        let count = reader.u32()? as usize;
        let mut dims = Vec::with_capacity(count.min(8));
        for _ in 0..count {
            dims.push(reader.u64()? as usize);
        }
        let kind = reader.u32()?;
        let offset = reader.u64()? as usize;
        if dims.is_empty() || dims.contains(&0) {
            return Err(format!("{name} has no shape"));
        }
        infos.push((name, dims, kind, offset));
    }

    let data_start = align(reader.pos, alignment);
    if data_start > bytes.len() {
        return Err("the model file ends before its tensors".to_string());
    }

    let mut tensors = HashMap::with_capacity(infos.len());
    for (name, dims, kind_id, offset) in infos {
        let kind = Kind::from_id(kind_id).ok_or_else(|| {
            format!("{name} uses an encoding this version cannot read ({kind_id})")
        })?;
        let elements: usize = dims.iter().product();
        if !elements.is_multiple_of(kind.block_size()) {
            return Err(format!("{name} is not a whole number of blocks"));
        }
        let len = kind.bytes_for(elements);
        let start = data_start + offset;
        if start + len > bytes.len() {
            return Err(format!("{name} reaches past the end of the file"));
        }
        tensors.insert(
            name,
            Tensor {
                kind,
                dims,
                start,
                len,
            },
        );
    }

    Ok(Gguf {
        data: bytes,
        meta,
        tensors,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put_u32(out: &mut Vec<u8>, v: u32) {
        out.extend_from_slice(&v.to_le_bytes());
    }

    fn put_str(out: &mut Vec<u8>, s: &str) {
        out.extend_from_slice(&(s.len() as u64).to_le_bytes());
        out.extend_from_slice(s.as_bytes());
    }

    #[test]
    fn reads_a_header_and_a_tensor() {
        let mut file = Vec::new();
        file.extend_from_slice(b"GGUF");
        put_u32(&mut file, 3);
        file.extend_from_slice(&1u64.to_le_bytes());
        file.extend_from_slice(&2u64.to_le_bytes());
        put_str(&mut file, "general.alignment");
        put_u32(&mut file, 4);
        put_u32(&mut file, 8);
        put_str(&mut file, "general.architecture");
        put_u32(&mut file, 8);
        put_str(&mut file, "llama");
        put_str(&mut file, "w");
        put_u32(&mut file, 1);
        file.extend_from_slice(&32u64.to_le_bytes());
        put_u32(&mut file, 2);
        file.extend_from_slice(&0u64.to_le_bytes());
        while file.len() % 8 != 0 {
            file.push(0);
        }
        file.extend_from_slice(&[0u8; 18]);

        let model = read(file).unwrap();
        assert_eq!(
            model.meta.get("general.architecture"),
            Some(&Meta::Text("llama".into()))
        );
        let (tensor, data) = model.tensor("w").unwrap();
        assert_eq!((tensor.kind, tensor.cols()), (Kind::Q4_0, 32));
        assert_eq!(data.len(), 18);
    }

    #[test]
    fn a_file_that_is_not_gguf_is_refused() {
        assert!(read(b"nope".to_vec()).is_err());
    }
}
